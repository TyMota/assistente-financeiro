import { dateInMonth, getCurrentMonthKey, getTodayDateString, shiftMonthKey } from "./format";
import { createRecurrence } from "./recurrences";
import { setBudget } from "./settings";
import { getStore, type WriteOp } from "./store";
import { createInstallmentTransactions } from "./transactions";
import type { Transaction } from "./types";

type Row = [description: string, cents: number, category: string, day: number];

const VARIABLE: Row[] = [
  ["Mercado do mês", 48_790, "food", 3],
  ["Pastel com caldo de cana", 1_850, "food", 6],
  ["Ifood", 6_490, "food", 9],
  ["Uber atrasado", 2_730, "transport", 10],
  ["Gasolina", 18_000, "transport", 12],
  ["Farmácia", 7_420, "health", 14],
  ["Boteco com a firma", 11_200, "leisure", 15],
  ["Mercado de novo", 23_560, "food", 18],
  ["Cinema", 6_800, "leisure", 20],
  ["Camiseta", 8_990, "clothing", 22],
  ["Pizza de domingo", 7_900, "food", 24],
];

/** Preenche o modo local com seis meses fictícios. Só use com a base vazia. */
export async function seedSampleData(uid: string): Promise<void> {
  const store = getStore();
  const today = getTodayDateString();
  const current = getCurrentMonthKey();
  const start = shiftMonthKey(current, -5);
  const ops: WriteOp[] = [];

  const add = (tx: Omit<Transaction, "id">) =>
    ops.push({ kind: "set", tx: { ...tx, id: store.newId(uid) } });

  for (let i = 0; i < 6; i++) {
    const month = shiftMonthKey(start, i);
    if (i % 2 === 1 && dateInMonth(month, 17) <= today) {
      add({
        description: "Freela de site", amountCents: 60_000 + i * 5_000, type: "income",
        category: "freelance", date: dateInMonth(month, 17), status: "paid",
      });
    }
    VARIABLE.forEach(([description, cents, category, day], j) => {
      const date = dateInMonth(month, day);
      // Mês corrente: só o que já aconteceu
      if (date > today) return;
      // Variação fixa por mês e linha, para os gráficos não ficarem retos
      const factor = 0.8 + (((i * 7 + j * 5) % 9) / 9) * 0.5;
      add({
        description, amountCents: Math.round((cents * factor) / 10) * 10, type: "expense",
        category, date, status: "paid",
      });
    });
  }
  // Uma conta esquecida do mês passado, para o Papi cobrar
  add({
    description: "IPTU (parcela)", amountCents: 9_870, type: "expense", category: "housing",
    date: dateInMonth(shiftMonthKey(current, -1), 20), status: "pending",
  });
  await store.commit(uid, ops);

  await createInstallmentTransactions(uid, {
    description: "Tênis parcelado", totalCents: 39_990, category: "clothing",
    baseDate: dateInMonth(shiftMonthKey(current, -1), 8), count: 4,
  });

  const recurrences = [
    ["Salário", 420_000, "income", "salary", 5],
    ["Aluguel", 130_000, "expense", "housing", 10],
    ["Internet", 9_990, "expense", "bills", 15],
    ["Luz", 14_350, "expense", "bills", 18],
    ["Netflix", 4_490, "expense", "leisure", 22],
  ] as const;
  for (const [description, amountCents, type, category, dayOfMonth] of recurrences) {
    const rec = await createRecurrence(uid, {
      description, amountCents, type, category, dayOfMonth, startMonth: start, active: true,
    });
    // Histórico já pago; o mês corrente é gerado sozinho como pendente
    const history: WriteOp[] = [];
    for (let i = 0; i < 5; i++) {
      const month = shiftMonthKey(start, i);
      history.push({
        kind: "set",
        tx: {
          id: `rec_${rec.id}_${month}`, description, amountCents, type, category,
          date: dateInMonth(month, dayOfMonth), status: "paid", recurrenceId: rec.id,
        },
      });
    }
    await store.commit(uid, history);
  }

  await setBudget(uid, "food", 100_000);
  await setBudget(uid, "leisure", 20_000);
  await setBudget(uid, "transport", 30_000);
}
