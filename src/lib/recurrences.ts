import {
  dateInMonth,
  getCurrentMonthKey,
  getTodayDateString,
  listMonthKeys,
  shiftMonthKey,
} from "./format";
import { assertValidTransaction } from "./store/sanitize";
import { getStore, type WriteOp } from "./store";
import { isCategoryType } from "./categories";
import { resolveAccountId } from "./financialAccounts";
import {
  Recurrence,
  RecurrenceInput,
  Transaction,
  TransactionStatus,
} from "./types";

/** Quantos meses à frente geramos lançamentos recorrentes */
const HORIZON_MONTHS = 12;

/** Id previsível por mês: duas abas gerando juntas não duplicam. */
export function occurrenceId(recurrenceId: string, monthKey: string): string {
  return `rec_${recurrenceId}_${monthKey}`;
}

/** O mês a que a ocorrência pertence vem do id, não da data (que pode ser editada). */
export function occurrenceMonth(tx: Transaction): string {
  return tx.id.startsWith("rec_") ? tx.id.slice(-7) : tx.date.slice(0, 7);
}

/** Lançamentos que deveriam existir no período e ainda não existem (pura). */
export function buildMissingOccurrences(
  recurrences: Recurrence[],
  fromMonth: string,
  toMonth: string,
  existingIds: ReadonlySet<string>,
): Transaction[] {
  const missing: Transaction[] = [];
  for (const rec of recurrences) {
    if (!rec.active) continue;
    for (const month of listMonthKeys(fromMonth, toMonth)) {
      if (month < rec.startMonth || rec.skippedMonths.includes(month)) continue;
      const id = occurrenceId(rec.id, month);
      if (existingIds.has(id)) continue;
      missing.push({
        id,
        description: rec.description,
        amountCents: rec.amountCents,
        type: rec.type,
        category: rec.category,
        accountId: rec.accountId,
        date: dateInMonth(month, rec.dayOfMonth),
        status: "pending",
        recurrenceId: rec.id,
      });
    }
  }
  return missing;
}

/** Gera as ocorrências que faltam e devolve só as novas. */
export async function ensureRecurrences(
  uid: string,
  fromMonth: string,
  toMonth: string,
  existing: Transaction[],
): Promise<Transaction[]> {
  const horizon = shiftMonthKey(getCurrentMonthKey(), HORIZON_MONTHS);
  const until = toMonth < horizon ? toMonth : horizon;
  if (fromMonth > until) return [];

  const store = getStore();
  const recurrences = await store.listRecurrences(uid);
  if (recurrences.length === 0) return [];

  const candidates = buildMissingOccurrences(
    recurrences,
    fromMonth,
    until,
    new Set(existing.map((t) => t.id)),
  );
  // Uma ocorrência movida para outro mês não aparece no período: confere pelo id
  const checks = await Promise.all(
    candidates.map(async (tx) => ((await store.get(uid, tx.id)) ? null : tx)),
  );
  const missing = checks.filter((tx): tx is Transaction => tx !== null);
  if (missing.length === 0) return [];

  await store.commit(
    uid,
    missing.map((tx): WriteOp => ({ kind: "set", tx })),
  );
  return missing;
}

export async function listRecurrences(uid: string): Promise<Recurrence[]> {
  const items = await getStore().listRecurrences(uid);
  return items.sort(
    (a, b) =>
      Number(b.active) - Number(a.active) || a.dayOfMonth - b.dayOfMonth,
  );
}

/** Cria a recorrência; `firstStatus` grava a primeira ocorrência já com esse status. */
export async function createRecurrence(
  uid: string,
  input: RecurrenceInput,
  firstStatus?: TransactionStatus,
): Promise<Recurrence> {
  const firstDate = dateInMonth(input.startMonth, input.dayOfMonth);
  assertValidTransaction({ ...input, date: firstDate });

  const store = getStore();
  if (!isCategoryType(input.type, input.category, await store.listCategories(uid))) throw new Error("Escolha uma categoria do mesmo tipo da recorrência.");
  input = { ...input, accountId: await resolveAccountId(uid, input.accountId) };
  const recurrence: Recurrence = {
    ...input,
    description: input.description.trim(),
    id: store.newId(uid),
    skippedMonths: [],
  };
  await store.saveRecurrence(uid, recurrence);

  if (firstStatus) {
    const [first] = buildMissingOccurrences(
      [recurrence],
      input.startMonth,
      input.startMonth,
      new Set(),
    );
    await store.commit(uid, [
      { kind: "set", tx: { ...first, status: firstStatus } },
    ]);
  }
  return recurrence;
}

async function futurePending(
  uid: string,
  recurrenceId: string,
): Promise<Transaction[]> {
  const today = getTodayDateString();
  const items = await getStore().listByField(uid, "recurrenceId", recurrenceId);
  return items.filter((t) => t.status === "pending" && t.date >= today);
}

/** Atualiza o modelo e as ocorrências pendentes daqui pra frente. O passado não muda. */
export async function updateRecurrence(
  uid: string,
  next: Recurrence,
): Promise<void> {
  assertValidTransaction({
    ...next,
    date: dateInMonth(getCurrentMonthKey(), next.dayOfMonth),
  });
  const store = getStore();
  if (!isCategoryType(next.type, next.category, await store.listCategories(uid))) throw new Error("Escolha uma categoria do mesmo tipo da recorrência.");
  next = { ...next, accountId: await resolveAccountId(uid, next.accountId) };
  const current = (await store.listRecurrences(uid)).find(
    (r) => r.id === next.id,
  );
  const saved: Recurrence = {
    ...next,
    description: next.description.trim(),
    // Ao reativar, recomeça neste mês em vez de cobrar os meses pausados
    startMonth:
      next.active && current && !current.active
        ? getCurrentMonthKey()
        : next.startMonth,
  };
  await store.saveRecurrence(uid, saved);

  const pending = await futurePending(uid, next.id);
  await store.commit(
    uid,
    pending.map(
      (tx): WriteOp =>
        saved.active
          ? {
              kind: "update",
              id: tx.id,
              fields: {
                description: saved.description,
                amountCents: saved.amountCents,
                category: saved.category,
                accountId: saved.accountId,
                date: dateInMonth(occurrenceMonth(tx), saved.dayOfMonth),
              },
            }
          : { kind: "delete", id: tx.id },
    ),
  );
}

/** Remove o modelo e o que ainda não venceu. O histórico fica. */
export async function deleteRecurrence(uid: string, id: string): Promise<void> {
  const store = getStore();
  const pending = await futurePending(uid, id);
  await store.deleteRecurrence(uid, id);
  await store.commit(
    uid,
    pending.map((tx): WriteOp => ({ kind: "delete", id: tx.id })),
  );
}

export async function skipRecurrenceMonth(
  uid: string,
  tx: Transaction,
  skip: boolean,
): Promise<void> {
  const store = getStore();
  const recurrences = await store.listRecurrences(uid);
  const recurrence = recurrences.find((r) => r.id === tx.recurrenceId);
  if (!recurrence) return;
  const month = occurrenceMonth(tx);
  const others = recurrence.skippedMonths.filter((m) => m !== month);
  await store.saveRecurrence(uid, {
    ...recurrence,
    skippedMonths: skip ? [...others, month] : others,
  });
}
