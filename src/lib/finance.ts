import {
  daysInMonth,
  getTodayDateString,
  listMonthKeys,
  shiftDays,
} from "./format";
import { getCategoryLabel, INVESTMENT_ACCOUNT_TYPE_ID, INVESTMENT_CATEGORY_ID, AccountTransfer, FinancialAccount, Transaction } from "./types";

/** Investimento é registrado, mas não compõe fluxo convencional nem saldo de conta. */
export function isInvestmentTransaction(transaction: Pick<Transaction, "category">): boolean {
  return transaction.category === INVESTMENT_CATEGORY_ID;
}

export function isConventionalTransaction(transaction: Pick<Transaction, "category"> & Partial<Pick<Transaction, "creditCardPayment">>): boolean {
  return !isInvestmentTransaction(transaction) && transaction.creditCardPayment !== true;
}

export function isBudgetCategory(categoryId: string): boolean {
  return categoryId !== INVESTMENT_CATEGORY_ID && categoryId !== "credit_card_payment";
}

/** Saldo atual: inicial mais transações liquidadas vinculadas à conta. */
export function calculateAccountBalance(account: Pick<FinancialAccount, "id" | "initialBalanceCents">, transactions: readonly Transaction[], transfers: readonly AccountTransfer[] = []): number {
  const transactionBalance = transactions.reduce((balance, tx) => {
    if (tx.accountId !== account.id || tx.status !== "paid" || (isInvestmentTransaction(tx) && tx.investmentCashImpact !== true)) return balance;
    return balance + (tx.type === "income" ? tx.amountCents : -tx.amountCents);
  }, account.initialBalanceCents);
  return transfers.reduce((balance, transfer) => {
    if (transfer.status !== "paid") return balance;
    if (transfer.fromAccountId === account.id && transfer.toAccountId === account.id) return balance;
    if (transfer.fromAccountId === account.id) return balance - transfer.amountCents;
    if (transfer.toAccountId === account.id) return balance + transfer.amountCents;
    return balance;
  }, transactionBalance);
}

export function isInvestmentAccount(account: Pick<FinancialAccount, "type">): boolean {
  return account.type === INVESTMENT_ACCOUNT_TYPE_ID;
}

export function calculateAvailableBalance(accounts: readonly FinancialAccount[], transactions: readonly Transaction[], transfers: readonly AccountTransfer[] = []): number {
  return accounts.filter((account) => !isInvestmentAccount(account)).reduce((sum, account) => sum + calculateAccountBalance(account, transactions, transfers), 0);
}

export function calculateNetWorth(accounts: readonly FinancialAccount[], transactions: readonly Transaction[], transfers: readonly AccountTransfer[] = [], portfolioValueCents = 0): number {
  return accounts.reduce((sum, account) => sum + calculateAccountBalance(account, transactions, transfers), 0) + portfolioValueCents;
}

export interface CategorySummary {
  categoryId: string;
  label: string;
  totalCents: number;
  percentage: number;
}

export interface MonthSummary {
  /** Apenas receitas com status "paid" (recebidas) */
  paidIncomeCents: number;
  /** Apenas despesas com status "paid" (pagas) */
  paidExpenseCents: number;
  /** paidIncomeCents - paidExpenseCents */
  balanceCents: number;
  /** Saldo previsto considerando pendências do mês */
  projectedBalanceCents: number;
  /** % da receita recebida já gasta. Pode passar de 100. null se ainda não entrou nada */
  expenseRatioPercent: number | null;
  pendingIncomeCents: number;
  pendingExpenseCents: number;
  totalExpenseCents: number;
  totalIncomeCents: number;
  /** Despesas por categoria (pagas + pendentes), da maior para a menor */
  expenseByCategory: CategorySummary[];
  /** Despesas pendentes do mês ordenadas por data */
  upcomingPendingExpenses: Transaction[];
}

export function calculateMonthSummary(transactions: Transaction[]): MonthSummary {
  let paidIncomeCents = 0;
  let paidExpenseCents = 0;
  let pendingIncomeCents = 0;
  let pendingExpenseCents = 0;
  const byCategory = new Map<string, number>();
  const pendingExpenses: Transaction[] = [];

  for (const tx of transactions) {
    if (!isConventionalTransaction(tx)) continue;
    if (tx.type === "income") {
      if (tx.status === "paid") paidIncomeCents += tx.amountCents;
      else pendingIncomeCents += tx.amountCents;
      continue;
    }
    byCategory.set(
      tx.category,
      (byCategory.get(tx.category) ?? 0) + tx.amountCents,
    );
    if (tx.status === "paid") {
      paidExpenseCents += tx.amountCents;
    } else {
      pendingExpenseCents += tx.amountCents;
      pendingExpenses.push(tx);
    }
  }

  const totalExpenseCents = paidExpenseCents + pendingExpenseCents;
  const balanceCents = paidIncomeCents - paidExpenseCents;

  return {
    paidIncomeCents,
    paidExpenseCents,
    balanceCents,
    projectedBalanceCents:
      balanceCents + pendingIncomeCents - pendingExpenseCents,
    expenseRatioPercent:
      paidIncomeCents > 0
        ? Math.round((paidExpenseCents / paidIncomeCents) * 100)
        : null,
    pendingIncomeCents,
    pendingExpenseCents,
    totalExpenseCents,
    totalIncomeCents: paidIncomeCents + pendingIncomeCents,
    expenseByCategory: Array.from(byCategory, ([categoryId, totalCents]) => ({
      categoryId,
      label: getCategoryLabel(categoryId),
      totalCents,
      percentage:
        totalExpenseCents > 0
          ? Math.round((totalCents / totalExpenseCents) * 100)
          : 0,
    })).sort((a, b) => b.totalCents - a.totalCents),
    upcomingPendingExpenses: pendingExpenses.sort((a, b) =>
      a.date.localeCompare(b.date),
    ),
  };
}

/** Despesas pendentes de meses anteriores: somem da visão mensal, mas não da vida. */
export function findOverdueBefore(
  transactions: Transaction[],
  monthKey: string,
): Transaction[] {
  return transactions
    .filter(
      (t) =>
        isConventionalTransaction(t) &&
        t.type === "expense" &&
        t.status === "pending" &&
        t.date < `${monthKey}-01`,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export interface DailyAllowance {
  /** Quanto dá para gastar por dia até o fim do mês (0 se não sobra nada) */
  perDayCents: number;
  daysLeft: number;
  /** Saldo previsto do mês menos atrasados de meses anteriores */
  availableCents: number;
  overdueBeforeCents: number;
  /** Parte do disponível que depende de receita que ainda não caiu */
  pendingIncomeCents: number;
}

/** Só faz sentido no mês corrente; em outros devolve null. */
export function calculateDailyAllowance(
  summary: MonthSummary,
  monthKey: string,
  overdueBefore: Transaction[],
  today = getTodayDateString(),
): DailyAllowance | null {
  if (today.slice(0, 7) !== monthKey) return null;
  const overdueBeforeCents = sum(overdueBefore);
  const availableCents = summary.projectedBalanceCents - overdueBeforeCents;
  const daysLeft = daysInMonth(monthKey) - Number(today.slice(8)) + 1;
  return {
    perDayCents: Math.max(0, Math.floor(availableCents / daysLeft)),
    daysLeft,
    availableCents,
    overdueBeforeCents,
    pendingIncomeCents: summary.pendingIncomeCents,
  };
}

export type BudgetState = "ok" | "warning" | "over";

export interface BudgetStatus {
  categoryId: string;
  label: string;
  limitCents: number;
  spentCents: number;
  /** Negativo quando estourou */
  remainingCents: number;
  percentage: number;
  state: BudgetState;
}

export const BUDGET_WARNING_PERCENT = 80;

export function calculateBudgets(
  summary: MonthSummary,
  budgets: Record<string, number>,
): BudgetStatus[] {
  return Object.entries(budgets).filter(([categoryId]) => isBudgetCategory(categoryId))
    .map(([categoryId, limitCents]): BudgetStatus => {
      const spentCents =
        summary.expenseByCategory.find((c) => c.categoryId === categoryId)
          ?.totalCents ?? 0;
      const percentage = Math.round((spentCents / limitCents) * 100);
      return {
        categoryId,
        label: getCategoryLabel(categoryId),
        limitCents,
        spentCents,
        remainingCents: limitCents - spentCents,
        percentage,
        state:
          spentCents > limitCents
            ? "over"
            : percentage >= BUDGET_WARNING_PERCENT
              ? "warning"
              : "ok",
      };
    })
    .sort((a, b) => b.percentage - a.percentage);
}

export type ChaosLevel = "empty" | "calm" | "sweating" | "smoking" | "fire";

export interface Chaos {
  level: ChaosLevel;
  /** 0 a 100 */
  score: number;
  /** Motivos objetivos, para o número não parecer mágico */
  reasons: string[];
}

/**
 * Caosômetro: soma fatores objetivos do mês.
 * Receita comprometida (até 45), previsão negativa (25),
 * atrasos (até 20) e orçamentos estourados (até 10).
 */
export function calculateChaos(params: {
  summary: MonthSummary;
  budgets: BudgetStatus[];
  overdueCount: number;
}): Chaos {
  const { summary, budgets, overdueCount } = params;
  if (
    summary.totalExpenseCents === 0 &&
    summary.totalIncomeCents === 0 &&
    overdueCount === 0
  ) {
    return { level: "empty", score: 0, reasons: [] };
  }

  const reasons: string[] = [];
  const committed =
    summary.totalIncomeCents > 0
      ? summary.totalExpenseCents / summary.totalIncomeCents
      : summary.totalExpenseCents > 0
        ? 1
        : 0;
  let score = Math.min(45, Math.round(committed * 45));
  if (summary.totalIncomeCents === 0 && summary.totalExpenseCents > 0) {
    reasons.push("nenhuma receita lançada no mês");
  } else if (committed >= 0.7) {
    reasons.push(`${Math.round(committed * 100)}% da receita comprometida`);
  }

  if (summary.projectedBalanceCents < 0) {
    score += 25;
    reasons.push("previsão de fechar no vermelho");
  }
  if (overdueCount > 0) {
    score += Math.min(20, 8 + overdueCount * 4);
    reasons.push(
      overdueCount === 1 ? "1 conta atrasada" : `${overdueCount} contas atrasadas`,
    );
  }
  const over = budgets.filter((b) => b.state === "over").length;
  if (over > 0) {
    score += Math.min(10, over * 5);
    reasons.push(
      over === 1 ? "1 orçamento estourado" : `${over} orçamentos estourados`,
    );
  }

  score = Math.min(100, score);
  const level: ChaosLevel =
    score >= 75 ? "fire" : score >= 50 ? "smoking" : score >= 30 ? "sweating" : "calm";
  return { level, score, reasons };
}

export interface MonthPoint {
  monthKey: string;
  incomeCents: number;
  expenseCents: number;
}

/** Receitas e despesas (pagas + pendentes) por mês, sem buracos. */
export function buildMonthlySeries(
  transactions: Transaction[],
  fromMonth: string,
  toMonth: string,
): MonthPoint[] {
  const points = new Map(
    listMonthKeys(fromMonth, toMonth).map((monthKey) => [
      monthKey,
      { monthKey, incomeCents: 0, expenseCents: 0 },
    ]),
  );
  for (const tx of transactions) {
    if (!isConventionalTransaction(tx)) continue;
    const point = points.get(tx.date.slice(0, 7));
    if (!point) continue;
    if (tx.type === "income") point.incomeCents += tx.amountCents;
    else point.expenseCents += tx.amountCents;
  }
  return [...points.values()];
}

/**
 * Gasto acumulado dia a dia. No mês corrente para em hoje
 * (o que ainda vai vencer não é ritmo de gasto).
 */
export function buildCumulativeExpenses(
  transactions: Transaction[],
  monthKey: string,
  today = getTodayDateString(),
): number[] {
  const total = daysInMonth(monthKey);
  const currentMonth = today.slice(0, 7);
  const lastDay =
    monthKey > currentMonth
      ? 0
      : monthKey === currentMonth
        ? Number(today.slice(8))
        : total;
  const perDay = new Array<number>(total).fill(0);
  for (const tx of transactions) {
    if (isConventionalTransaction(tx) && tx.type === "expense" && tx.date.startsWith(monthKey)) {
      perDay[Number(tx.date.slice(8)) - 1] += tx.amountCents;
    }
  }
  let acc = 0;
  return perDay.slice(0, lastDay).map((v) => (acc += v));
}

export interface CategoryChange {
  categoryId: string;
  label: string;
  currentCents: number;
  previousCents: number;
  deltaCents: number;
}

/** Compara despesas por categoria entre dois meses, maior mudança primeiro. */
export function compareCategories(
  current: MonthSummary,
  previous: MonthSummary,
): CategoryChange[] {
  const ids = new Set([
    ...current.expenseByCategory.map((c) => c.categoryId),
    ...previous.expenseByCategory.map((c) => c.categoryId),
  ]);
  const find = (s: MonthSummary, id: string) =>
    s.expenseByCategory.find((c) => c.categoryId === id)?.totalCents ?? 0;
  return [...ids]
    .map((categoryId) => {
      const currentCents = find(current, categoryId);
      const previousCents = find(previous, categoryId);
      return {
        categoryId,
        label: getCategoryLabel(categoryId),
        currentCents,
        previousCents,
        deltaCents: currentCents - previousCents,
      };
    })
    .sort((a, b) => Math.abs(b.deltaCents) - Math.abs(a.deltaCents));
}

/** Despesas pendentes que vencem de hoje até `days` dias à frente. */
export function findDueSoon(
  transactions: Transaction[],
  days: number,
  today = getTodayDateString(),
): Transaction[] {
  const until = shiftDays(today, days);
  return transactions
    .filter(
      (t) =>
        isConventionalTransaction(t) &&
        t.type === "expense" &&
        t.status === "pending" &&
        t.date >= today &&
        t.date <= until,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function sum(transactions: Transaction[]): number {
  return transactions.reduce((acc, t) => acc + (isConventionalTransaction(t) ? t.amountCents : 0), 0);
}
