"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { MonthSelector } from "@/components/MonthSelector";
import { QuickAssistant } from "@/components/QuickAssistant";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { TransactionItem } from "@/components/TransactionItem";
import { useAuth } from "@/contexts/AuthContext";
import { getCategoryVisual } from "@/lib/categoryMeta";
import { calculateMonthSummary } from "@/lib/finance";
import { formatCurrencyFromCents, getCurrentMonthKey } from "@/lib/format";
import {
  listTransactionsByMonth,
  toggleTransactionStatus,
} from "@/lib/transactions";
import { Transaction } from "@/lib/types";

function DashboardContent() {
  const { user } = useAuth();
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [hideValues, setHideValues] = useState(false);

  const loadMonth = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const items = await listTransactionsByMonth(user.uid, monthKey);
      setTransactions(items);
    } catch {
      setError("Não foi possível carregar o resumo do mês.");
    } finally {
      setLoading(false);
    }
  }, [user, monthKey]);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth]);

  const summary = useMemo(
    () => calculateMonthSummary(transactions),
    [transactions],
  );

  function displayMoney(cents: number): string {
    return hideValues ? "R$ •••••" : formatCurrencyFromCents(cents);
  }

  async function handleToggleStatus(tx: Transaction) {
    if (!user) return;
    const nextStatus = tx.status === "paid" ? "pending" : "paid";
    setBusyId(tx.id);
    try {
      await toggleTransactionStatus(user.uid, tx.id, nextStatus);
      setTransactions((prev) =>
        prev.map((item) =>
          item.id === tx.id ? { ...item, status: nextStatus } : item,
        ),
      );
    } catch {
      setError("Não foi possível atualizar o status.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AppShell title="Resumo">
      <div className="space-y-4">
        <MonthSelector monthKey={monthKey} onChange={setMonthKey} />

        {user ? (
          <QuickAssistant uid={user.uid} onSaved={loadMonth} />
        ) : null}

        {loading ? (
          <LoadingState label="Calculando resumo do mês..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadMonth} />
        ) : (
          <>
            {/* Hero Card — Verdict-First (Obsidian + Emerald) */}
            <section className="relative overflow-hidden rounded-3xl bg-slate-900 p-5 text-white shadow-sm">
              <div className="pointer-events-none absolute -right-10 -top-10 h-36 w-36 rounded-full bg-emerald-500/15 blur-2xl" />

              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-medium text-slate-400">
                      Saldo realizado no mês
                    </p>
                    <button
                      type="button"
                      onClick={() => setHideValues((v) => !v)}
                      aria-label={
                        hideValues ? "Mostrar valores" : "Ocultar valores"
                      }
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-slate-300 active:bg-white/20"
                    >
                      {hideValues ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  <p className="mt-1.5 text-3xl font-extrabold tracking-tight tabular-nums">
                    {displayMoney(summary.balanceCents)}
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/5 px-3 py-2 text-right">
                  <p className="text-[11px] font-medium text-slate-400">
                    Previsto
                  </p>
                  <p className="text-xs font-bold tabular-nums text-emerald-300">
                    {displayMoney(summary.projectedBalanceCents)}
                  </p>
                </div>
              </div>

              {/* Barra de comprometimento da receita */}
              {summary.paidIncomeCents > 0 || summary.paidExpenseCents > 0 ? (
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Comprometimento da receita</span>
                    <span className="font-semibold tabular-nums text-slate-200">
                      {summary.expenseRatioPercent}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all ${
                        summary.expenseRatioPercent >= 90
                          ? "bg-rose-400"
                          : "bg-emerald-400"
                      }`}
                      style={{ width: `${summary.expenseRatioPercent}%` }}
                    />
                  </div>
                </div>
              ) : null}

              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-white/10 pt-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
                    <ArrowUpRight className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400">Recebidas</p>
                    <p className="truncate text-sm font-bold tabular-nums text-white">
                      {displayMoney(summary.paidIncomeCents)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
                    <ArrowDownLeft className="h-4.5 w-4.5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400">Pagas</p>
                    <p className="truncate text-sm font-bold tabular-nums text-white">
                      {displayMoney(summary.paidExpenseCents)}
                    </p>
                  </div>
                </div>
              </div>
            </section>

            {/* Bento Grid: Pendências (Money in Motion) */}
            <section className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>A receber</span>
                </div>
                <p className="mt-1.5 text-lg font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
                  {displayMoney(summary.pendingIncomeCents)}
                </p>
              </div>

              <div
                className={`rounded-2xl border p-4 ${
                  summary.pendingExpenseCents > 0
                    ? "border-amber-200/90 bg-amber-50/40 dark:border-amber-500/30 dark:bg-amber-500/10"
                    : "border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-900"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>A pagar</span>
                </div>
                <p className="mt-1.5 text-lg font-bold tracking-tight tabular-nums text-amber-700 dark:text-amber-300">
                  {displayMoney(summary.pendingExpenseCents)}
                </p>
              </div>
            </section>

            {/* Insights do Assistente */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-2 flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Leitura do mês
                </h2>
              </div>
              <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                {summary.insights.map((msg, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {msg}
                  </li>
                ))}
              </ul>
            </section>

            {transactions.length === 0 ? (
              <EmptyState
                title="Sem lançamentos neste mês"
                description="Use a conversa acima ou toque em + Novo para registrar sua primeira receita ou despesa."
                action={
                  <Link
                    href="/lancamentos/novo"
                    className="inline-flex min-h-11 items-center rounded-full bg-slate-900 px-5 text-sm font-semibold text-white active:bg-slate-800"
                  >
                    Adicionar manualmente
                  </Link>
                }
              />
            ) : (
              <>
                {/* Resumo por categoria com ícones */}
                <section className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                      Despesas por categoria
                    </h2>
                    <span className="text-xs font-medium text-slate-400">
                      Toque para filtrar
                    </span>
                  </div>
                  {summary.expenseByCategory.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Nenhuma despesa registrada neste mês.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {summary.expenseByCategory.map((cat) => {
                        const visual = getCategoryVisual(cat.categoryId);
                        const CatIcon = visual.icon;
                        return (
                          <Link
                            key={cat.categoryId}
                            href={`/lancamentos?month=${monthKey}&category=${cat.categoryId}`}
                            className="flex items-center gap-3 rounded-2xl p-2 -mx-2 transition-colors active:bg-slate-50 dark:active:bg-slate-800"
                          >
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${visual.bgClass} ${visual.textClass}`}
                            >
                              <CatIcon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="mb-1 flex items-center justify-between text-sm">
                                <span className="truncate font-semibold text-slate-800 dark:text-slate-100">
                                  {cat.label}
                                </span>
                                <span className="ml-2 shrink-0 font-bold tabular-nums text-slate-900 dark:text-white">
                                  {displayMoney(cat.totalCents)}{" "}
                                  <span className="text-xs font-medium text-slate-400">
                                    {cat.percentage}%
                                  </span>
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                                <div
                                  className={`h-full rounded-full ${visual.barClass}`}
                                  style={{ width: `${cat.percentage}%` }}
                                />
                              </div>
                            </div>
                            <ChevronRight className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Próximos pagamentos pendentes */}
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <h2 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                      Próximos pagamentos pendentes
                    </h2>
                    <Link
                      href="/lancamentos"
                      className="inline-flex min-h-10 items-center text-xs font-semibold text-emerald-700 dark:text-emerald-400"
                    >
                      Ver todos
                    </Link>
                  </div>

                  {summary.upcomingPendingExpenses.length === 0 ? (
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                      Nenhum pagamento pendente neste mês.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {summary.upcomingPendingExpenses.slice(0, 5).map((tx) => (
                        <TransactionItem
                          key={tx.id}
                          transaction={tx}
                          onToggleStatus={handleToggleStatus}
                          busy={busyId === tx.id}
                        />
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function HomePage() {
  return (
    <AuthGuard>
      <DashboardContent />
    </AuthGuard>
  );
}
