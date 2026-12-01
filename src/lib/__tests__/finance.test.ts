import { describe, expect, it } from "vitest";
import {
  buildCumulativeExpenses,
  buildMonthlySeries,
  calculateBudgets,
  calculateChaos,
  calculateDailyAllowance,
  calculateAccountBalance,
  calculateAvailableBalance,
  calculateNetWorth,
  calculateMonthSummary,
  findOverdueBefore,
} from "../finance";
import { addMonthsToDateString, dateInMonth, shiftMonthKey } from "../format";
import { buildMissingOccurrences } from "../recurrences";
import { buildInstallments, splitInstallments } from "../transactions";
import type { Recurrence, Transaction } from "../types";

let seq = 0;
const tx = (over: Partial<Transaction>): Transaction => ({
  id: `t${seq++}`,
  description: "x",
  amountCents: 1000,
  type: "expense",
  category: "food",
  date: "2026-12-05",
  status: "paid",
  ...over,
});

const MONTH = [
  tx({ type: "income", category: "salary", amountCents: 300_000 }),
  tx({ type: "income", category: "freelance", amountCents: 50_000, status: "pending" }),
  tx({ amountCents: 100_000 }),
  tx({ category: "housing", amountCents: 120_000, status: "pending", date: "2026-12-20" }),
];

describe("resumo do mês", () => {
  const s = calculateMonthSummary(MONTH);
  it("separa realizado e previsto", () => {
    expect(s.balanceCents).toBe(200_000);
    expect(s.projectedBalanceCents).toBe(130_000);
    expect(s.expenseRatioPercent).toBe(33);
  });
  it("não esconde gasto acima de 100% da receita", () => {
    const over = calculateMonthSummary([
      tx({ type: "income", amountCents: 1000 }),
      tx({ amountCents: 2500 }),
    ]);
    expect(over.expenseRatioPercent).toBe(250);
  });
});

describe("saldo de contas", () => {
  it("soma saldo inicial e movimentações pagas da conta, ignorando pendências e investimentos", () => {
    const account = { id: "bank", initialBalanceCents: 25_000 };
    const items = [
      tx({ type: "income", category: "salary", accountId: "bank", amountCents: 15_000 }),
      tx({ type: "expense", accountId: "bank", amountCents: 4_000 }),
      tx({ type: "income", accountId: "bank", status: "pending", amountCents: 50_000 }),
      tx({ type: "expense", category: "investment", accountId: "bank", amountCents: 7_000 }),
      tx({ type: "expense", accountId: "cash", amountCents: 2_000 }),
    ];
    expect(calculateAccountBalance(account, items)).toBe(36_000);
  });
  it("separa dinheiro disponível de patrimônio e registra transferências sem criar receita/despesa", () => {
    const accounts = [
      { id: "checking", type: "checking", initialBalanceCents: 100_000, name: "Banco", icon: "Landmark", isDefault: true },
      { id: "investment-account", type: "investment", initialBalanceCents: 50_000, name: "Aplicações", icon: "TrendingUp", isDefault: false },
    ];
    const items = [
      tx({ type: "income", category: "salary", accountId: "checking", amountCents: 20_000 }),
      tx({ type: "expense", category: "food", accountId: "investment-account", amountCents: 5_000 }),
      tx({ type: "expense", category: "investment", accountId: "investment-account", amountCents: 80_000 }),
    ];
    const transfers = [{ id: "move-1", description: "Aplicação", amountCents: 10_000, fromAccountId: "checking", toAccountId: "investment-account", date: "2026-12-05", status: "paid" as const }];
    expect(calculateAvailableBalance(accounts, items, transfers)).toBe(110_000);
    expect(calculateNetWorth(accounts, items, transfers)).toBe(165_000);
  });
});

describe("categoria especial de investimento", () => {
  it("ignora investimento nos totais convencionais sem eliminar o lançamento", () => {
    const special = tx({ category: "investment", amountCents: 90_000 });
    const summary = calculateMonthSummary([...MONTH, special]);
    expect(summary.totalExpenseCents).toBe(220_000);
    expect(summary.expenseByCategory.some((item) => item.categoryId === "investment")).toBe(false);
  });
});

describe("quanto posso gastar por dia", () => {
  const s = calculateMonthSummary(MONTH);
  it("divide o previsto, menos atrasados antigos, pelos dias restantes", () => {
    const late = [tx({ date: "2026-11-10", status: "pending", amountCents: 30_000 })];
    const a = calculateDailyAllowance(s, "2026-12", late, "2026-12-22");
    expect(a).toMatchObject({ daysLeft: 10, availableCents: 100_000, perDayCents: 10_000 });
  });
  it("último dia conta como um dia", () => {
    expect(calculateDailyAllowance(s, "2026-12", [], "2026-12-31")?.daysLeft).toBe(1);
  });
  it("só vale para o mês corrente e nunca fica negativo", () => {
    expect(calculateDailyAllowance(s, "2026-11", [], "2026-12-22")).toBeNull();
    const broke = calculateMonthSummary([tx({ amountCents: 5000 })]);
    expect(calculateDailyAllowance(broke, "2026-12", [], "2026-12-01")?.perDayCents).toBe(0);
  });
});

describe("orçamentos e caos", () => {
  it("classifica pelo gasto", () => {
    const s = calculateMonthSummary([tx({ amountCents: 8000 })]);
    const state = (limit: number) => calculateBudgets(s, { food: limit })[0].state;
    expect(state(20_000)).toBe("ok");
    expect(state(10_000)).toBe("warning");
    expect(state(8000)).toBe("warning");
    expect(state(7999)).toBe("over");
  });
  it("vai de vazio a fogo", () => {
    const level = (list: Transaction[], overdueCount = 0) =>
      calculateChaos({ summary: calculateMonthSummary(list), budgets: [], overdueCount }).level;
    expect(level([])).toBe("empty");
    expect(level([tx({ type: "income", amountCents: 100_000 }), tx({ amountCents: 10_000 })])).toBe("calm");
    expect(level([tx({ amountCents: 10_000 })], 3)).toBe("fire");
  });
});

describe("séries", () => {
  it("não deixa buraco nos meses", () => {
    const series = buildMonthlySeries(MONTH, "2026-10", "2026-12");
    expect(series.map((p) => p.expenseCents)).toEqual([0, 0, 220_000]);
  });
  it("acumulado para em hoje no mês corrente", () => {
    const acc = buildCumulativeExpenses(MONTH, "2026-12", "2026-12-06");
    expect(acc).toEqual([0, 0, 0, 0, 100_000, 100_000]);
  });
  it("acha pendências de meses anteriores", () => {
    const old = tx({ date: "2026-11-30", status: "pending" });
    expect(findOverdueBefore([...MONTH, old], "2026-12")).toEqual([old]);
  });
});

describe("parcelas", () => {
  it("soma sempre bate com o total", () => {
    for (const [total, n] of [[10_000, 3], [9_999, 7], [1, 1]]) {
      expect(splitInstallments(total, n).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
  it("respeita fim de mês e status por data", () => {
    const list = buildInstallments(
      { description: "TV (1/2)", totalCents: 30_000, category: "leisure", baseDate: "2026-10-31", count: 3 },
      "g",
      () => `i${seq++}`,
      "2026-12-01",
    );
    expect(list.map((t) => t.date)).toEqual(["2026-10-31", "2026-11-30", "2026-12-31"]);
    expect(list.map((t) => t.status)).toEqual(["paid", "paid", "pending"]);
    expect(list[0].description).toBe("TV (1/3)");
  });
});

describe("recorrências", () => {
  const rec: Recurrence = {
    id: "r1", description: "Netflix", amountCents: 4500, type: "expense",
    category: "leisure", dayOfMonth: 31, startMonth: "2026-11", active: true,
    skippedMonths: ["2026-12"],
  };
  it("gera só o que falta, do início em diante, pulando meses apagados", () => {
    const made = buildMissingOccurrences([rec], "2026-10", "2027-02", new Set(["rec_r1_2026-11"]));
    expect(made.map((t) => t.date)).toEqual(["2027-01-31", "2027-02-28"]);
  });
  it("pausada não gera", () => {
    expect(buildMissingOccurrences([{ ...rec, active: false }], "2026-11", "2026-11", new Set())).toEqual([]);
  });
});

describe("datas", () => {
  it("vira o ano e limita o dia", () => {
    expect(shiftMonthKey("2026-12", 1)).toBe("2027-01");
    expect(shiftMonthKey("2026-01", -1)).toBe("2025-12");
    expect(addMonthsToDateString("2027-01-31", 1)).toBe("2027-02-28");
    expect(dateInMonth("2028-02", 31)).toBe("2028-02-29");
  });
});
