import {
  addMonthsToDateString,
  getMonthRange,
  getTodayDateString,
} from "./format";
import { assertValidTransaction } from "./store/sanitize";
import { getStore, type WriteOp } from "./store";
import { ensureRecurrences, skipRecurrenceMonth } from "./recurrences";
import { isCategoryType } from "./categories";
import { resolveAccountId } from "./financialAccounts";
import {
  MAX_INSTALLMENTS,
  Transaction,
  TransactionFields,
  TransactionInput,
  TransactionStatus,
} from "./types";

/** Divide totalCents em `count` parcelas, ajustando centavos na última. */
export function splitInstallments(totalCents: number, count: number): number[] {
  if (count <= 1) return [totalCents];
  const base = Math.floor(totalCents / count);
  const parts = Array.from({ length: count }, () => base);
  parts[count - 1] += totalCents - base * count;
  return parts;
}

/** Lista lançamentos entre dois meses (inclusive), gerando recorrências que faltam. */
export async function listTransactionsBetweenMonths(
  uid: string,
  fromMonth: string,
  toMonth: string,
): Promise<Transaction[]> {
  const start = getMonthRange(fromMonth).start;
  const end = getMonthRange(toMonth).end;
  const existing = await getStore().listByRange(uid, start, end);
  const created = await ensureRecurrences(uid, fromMonth, toMonth, existing);
  if (created.length === 0) return existing;
  return [...existing, ...created].sort((a, b) => b.date.localeCompare(a.date));
}

export async function listTransactionsByMonth(
  uid: string,
  monthKey: string,
): Promise<Transaction[]> {
  return listTransactionsBetweenMonths(uid, monthKey, monthKey);
}

export async function listAllTransactions(uid: string): Promise<Transaction[]> {
  return getStore().listAll(uid);
}

export async function getTransactionById(
  uid: string,
  id: string,
): Promise<Transaction | null> {
  return getStore().get(uid, id);
}

export async function createTransaction(
  uid: string,
  input: TransactionInput,
): Promise<Transaction> {
  assertValidTransaction(input);
  const store = getStore();
  if (!isCategoryType(input.type, input.category, await store.listCategories(uid))) throw new Error("Escolha uma categoria do mesmo tipo do lançamento.");
  const accountId = await resolveAccountId(uid, input.accountId);
  const tx: Transaction = {
    ...input,
    accountId,
    description: input.description.trim(),
    id: store.newId(uid),
  };
  await store.commit(uid, [{ kind: "set", tx }]);
  return tx;
}

export interface InstallmentParams {
  description: string;
  totalCents: number;
  category: string;
  accountId?: string;
  baseDate: string;
  count: number;
  startsNextMonth?: boolean;
  /** Status das parcelas com data até hoje; as futuras ficam pendentes */
  firstStatus?: TransactionStatus;
  replaceSingleId?: string;
  replaceGroupId?: string;
}

export interface InstallmentCreationResult {
  groupId: string;
  firstId: string;
  transactions: Transaction[];
}

/** Monta as parcelas sem gravar (pura, testável). */
export function buildInstallments(
  params: InstallmentParams,
  groupId: string,
  newId: () => string,
  today: string,
): Transaction[] {
  const amounts = splitInstallments(params.totalCents, params.count);
  const offset = params.startsNextMonth ? 1 : 0;
  const description = params.description
    .trim()
    .replace(/\s*\(\d+\/\d+\)$/, "")
    .slice(0, 110);

  return amounts.map((amountCents, i) => {
    const date = addMonthsToDateString(params.baseDate, offset + i);
    return {
      id: newId(),
      description: `${description} (${i + 1}/${params.count})`,
      amountCents,
      type: "expense",
      category: params.category,
      accountId: params.accountId,
      date,
      // Parcela com data passada já foi cobrada; futura ainda vai doer
      status: date <= today ? (params.firstStatus ?? "paid") : "pending",
      installmentGroupId: groupId,
      installmentIndex: i + 1,
      installmentTotal: params.count,
      totalPurchaseCents: params.totalCents,
    };
  });
}

export async function createInstallmentTransactions(
  uid: string,
  params: InstallmentParams,
): Promise<InstallmentCreationResult> {
  if (
    !Number.isInteger(params.count) ||
    params.count < 2 ||
    params.count > MAX_INSTALLMENTS
  ) {
    throw new Error(`O parcelamento vai de 2x a ${MAX_INSTALLMENTS}x.`);
  }
  if (params.totalCents < params.count) {
    throw new Error("O valor é pequeno demais para tantas parcelas.");
  }
  assertValidTransaction({
    description: params.description,
    amountCents: params.totalCents,
    date: params.baseDate,
    category: params.category,
  });

  const store = getStore();
  if (!isCategoryType("expense", params.category, await store.listCategories(uid))) throw new Error("Escolha uma categoria de despesa.");
  params = { ...params, accountId: await resolveAccountId(uid, params.accountId) };
  const ops: WriteOp[] = [];

  if (params.replaceSingleId) {
    ops.push({ kind: "delete", id: params.replaceSingleId });
  }
  if (params.replaceGroupId) {
    const existing = await store.listByField(
      uid,
      "installmentGroupId",
      params.replaceGroupId,
    );
    ops.push(...existing.map((t): WriteOp => ({ kind: "delete", id: t.id })));
  }

  const groupId = store.newId(uid);
  const transactions = buildInstallments(
    params,
    groupId,
    () => store.newId(uid),
    getTodayDateString(),
  );
  ops.push(...transactions.map((tx): WriteOp => ({ kind: "set", tx })));

  await store.commit(uid, ops);
  return { groupId, firstId: transactions[0].id, transactions };
}

export async function updateTransactionFields(
  uid: string,
  id: string,
  fields: TransactionFields,
): Promise<void> {
  const store = getStore();
  let current: Transaction | null = null;
  if (fields.category || fields.status !== undefined) current = await store.get(uid, id);
  if (fields.category && current) {
    if (!isCategoryType(fields.type ?? current.type, fields.category, await store.listCategories(uid))) throw new Error("Escolha uma categoria do mesmo tipo do lançamento.");
  }
  if (current && !current.accountId && (fields.category !== undefined || fields.status !== undefined)) fields = { ...fields, accountId: await resolveAccountId(uid) };
  await store.commit(uid, [{ kind: "update", id, fields }]);
}

export async function updateTransaction(
  uid: string,
  id: string,
  input: TransactionInput,
): Promise<void> {
  assertValidTransaction(input);
  if (!isCategoryType(input.type, input.category, await getStore().listCategories(uid))) throw new Error("Escolha uma categoria do mesmo tipo do lançamento.");
  const accountId = await resolveAccountId(uid, input.accountId);
  const { description, amountCents, type, category, date, status } = input;
  await updateTransactionFields(uid, id, {
    description: description.trim(),
    amountCents,
    type,
    category,
    accountId,
    date,
    status,
  });
}

export async function updateInstallmentGroupCategory(
  uid: string,
  groupId: string,
  category: string,
): Promise<void> {
  const store = getStore();
  const items = await store.listByField(uid, "installmentGroupId", groupId);
  if (!isCategoryType("expense", category, await store.listCategories(uid))) throw new Error("Escolha uma categoria de despesa.");
  const accountId = items.some((item) => !item.accountId) ? await resolveAccountId(uid) : undefined;
  await store.commit(
    uid,
    items.map((t): WriteOp => ({ kind: "update", id: t.id, fields: { category, accountId: t.accountId ?? accountId } })),
  );
}

export async function toggleTransactionStatus(
  uid: string,
  id: string,
  nextStatus: TransactionStatus,
): Promise<void> {
  await updateTransactionFields(uid, id, { status: nextStatus });
}

export type DeleteScope = "one" | "following" | "all";

/**
 * Apaga um lançamento e devolve o que foi apagado, para permitir desfazer.
 * Em parcelamento, `scope` decide se vai só esta, esta e as próximas, ou todas.
 */
export async function deleteTransaction(
  uid: string,
  id: string,
  scope: DeleteScope = "one",
): Promise<Transaction[]> {
  const store = getStore();
  const tx = await store.get(uid, id);
  if (!tx) return [];

  let targets = [tx];
  if (scope !== "one" && tx.installmentGroupId) {
    const group = await store.listByField(
      uid,
      "installmentGroupId",
      tx.installmentGroupId,
    );
    targets =
      scope === "all"
        ? group
        : group.filter(
            (t) => (t.installmentIndex ?? 0) >= (tx.installmentIndex ?? 0),
          );
  }

  // Antes de apagar: sem isso a recorrência recriaria o lançamento
  if (tx.recurrenceId) await skipRecurrenceMonth(uid, tx, true);
  await store.commit(
    uid,
    targets.map((t): WriteOp => ({ kind: "delete", id: t.id })),
  );
  return targets;
}

/** Desfaz um deleteTransaction. */
export async function restoreTransactions(
  uid: string,
  transactions: Transaction[],
): Promise<void> {
  await getStore().commit(
    uid,
    transactions.map((tx): WriteOp => ({ kind: "set", tx })),
  );
  for (const tx of transactions) {
    if (tx.recurrenceId) await skipRecurrenceMonth(uid, tx, false);
  }
}
