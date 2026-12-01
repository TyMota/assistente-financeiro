import { formatCurrencyFromCents, getTodayDateString } from "./format";
import { getCategoryLabel, Transaction } from "./types";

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
  /** Percentual da receita recebida já comprometida com despesas pagas */
  expenseRatioPercent: number;
  /** Receitas pendentes */
  pendingIncomeCents: number;
  /** Despesas pendentes */
  pendingExpenseCents: number;
  /** Resumo de despesas por categoria (pagas + pendentes para visão do mês, ordenado do maior pro menor) */
  expenseByCategory: CategorySummary[];
  /** Próximos pagamentos pendentes ordenados por data */
  upcomingPendingExpenses: Transaction[];
  /** Avisos simples gerados a partir dos dados do mês */
  insights: string[];
}

export function calculateMonthSummary(transactions: Transaction[]): MonthSummary {
  let paidIncomeCents = 0;
  let paidExpenseCents = 0;
  let pendingIncomeCents = 0;
  let pendingExpenseCents = 0;

  const expenseCategoryMap = new Map<string, number>();
  let totalAllExpensesCents = 0;
  const pendingExpenses: Transaction[] = [];

  for (const tx of transactions) {
    if (tx.type === "income") {
      if (tx.status === "paid") {
        paidIncomeCents += tx.amountCents;
      } else {
        pendingIncomeCents += tx.amountCents;
      }
    } else {
      totalAllExpensesCents += tx.amountCents;
      expenseCategoryMap.set(
        tx.category,
        (expenseCategoryMap.get(tx.category) ?? 0) + tx.amountCents,
      );

      if (tx.status === "paid") {
        paidExpenseCents += tx.amountCents;
      } else {
        pendingExpenseCents += tx.amountCents;
        pendingExpenses.push(tx);
      }
    }
  }

  const balanceCents = paidIncomeCents - paidExpenseCents;
  const projectedBalanceCents =
    balanceCents + pendingIncomeCents - pendingExpenseCents;
  const expenseRatioPercent =
    paidIncomeCents > 0
      ? Math.min(100, Math.round((paidExpenseCents / paidIncomeCents) * 100))
      : paidExpenseCents > 0
        ? 100
        : 0;

  const expenseByCategory: CategorySummary[] = Array.from(expenseCategoryMap.entries())
    .map(([categoryId, totalCents]) => ({
      categoryId,
      label: getCategoryLabel(categoryId),
      totalCents,
      percentage:
        totalAllExpensesCents > 0
          ? Math.round((totalCents / totalAllExpensesCents) * 100)
          : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents);

  const upcomingPendingExpenses = [...pendingExpenses].sort((a, b) =>
    a.date.localeCompare(b.date),
  );

  const insights = buildAssistantInsights({
    transactionsCount: transactions.length,
    balanceCents,
    paidIncomeCents,
    paidExpenseCents,
    pendingExpenseCents,
    expenseByCategory,
    upcomingPendingExpenses,
  });

  return {
    paidIncomeCents,
    paidExpenseCents,
    balanceCents,
    projectedBalanceCents,
    expenseRatioPercent,
    pendingIncomeCents,
    pendingExpenseCents,
    expenseByCategory,
    upcomingPendingExpenses,
    insights,
  };
}

function buildAssistantInsights(params: {
  transactionsCount: number;
  balanceCents: number;
  paidIncomeCents: number;
  paidExpenseCents: number;
  pendingExpenseCents: number;
  expenseByCategory: CategorySummary[];
  upcomingPendingExpenses: Transaction[];
}): string[] {
  if (params.transactionsCount === 0) {
    return [
      "Nenhum lançamento neste mês ainda. Use o botão + para registrar sua primeira receita ou despesa.",
    ];
  }

  const messages: string[] = [];
  const today = getTodayDateString();

  if (params.balanceCents < 0) {
    messages.push(
      `Atenção: suas despesas pagas superam as receitas recebidas em ${formatCurrencyFromCents(Math.abs(params.balanceCents))}.`,
    );
  } else if (params.paidIncomeCents > 0) {
    const projected = params.balanceCents - params.pendingExpenseCents;
    if (projected < 0) {
      messages.push(
        `Seu saldo atual é positivo, mas há ${formatCurrencyFromCents(params.pendingExpenseCents)} em despesas pendentes que podem deixá-lo negativo.`,
      );
    } else {
      messages.push(
        `Saldo positivo de ${formatCurrencyFromCents(params.balanceCents)} no mês, com folga mesmo após pagar as pendências.`,
      );
    }
  }

  const overdue = params.upcomingPendingExpenses.filter((tx) => tx.date < today);
  if (overdue.length > 0) {
    messages.push(
      `Você tem ${overdue.length} pagamento(s) pendente(s) com data anterior a hoje.`,
    );
  }

  const topCategory = params.expenseByCategory[0];
  if (topCategory && topCategory.percentage >= 35) {
    messages.push(
      `${topCategory.label} concentra ${topCategory.percentage}% das despesas deste mês (${formatCurrencyFromCents(topCategory.totalCents)}).`,
    );
  }

  return messages;
}
