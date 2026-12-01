"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Equal } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AccountBalanceSummary } from "@/components/AccountBalanceSummary";
import { AuthGuard } from "@/components/AuthGuard";
import { IncomeExpenseChart, PaceChart } from "@/components/charts";
import { MonthSelector } from "@/components/MonthSelector";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { SectionTitle } from "@/components/ui";
import { useAccountTransfers, useAccounts, useAllTransactions, useAppData, useTransactions } from "@/contexts/AppDataContext";
import { getCategoryVisual } from "@/lib/categoryMeta";
import {
  buildCumulativeExpenses,
  buildMonthlySeries,
  calculateMonthSummary,
  compareCategories,
  isConventionalTransaction,
} from "@/lib/finance";
import { daysInMonth, formatMonthShort, getCurrentMonthKey, shiftMonthKey } from "@/lib/format";

const MONTHS = 6;

function Delta({ cents }: { cents: number }) {
  const { money } = useAppData();
  if (cents === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-ink-2">
        <Equal className="h-3.5 w-3.5" aria-hidden /> igual
      </span>
    );
  }
  const up = cents > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${up ? "text-bad" : "text-good"}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {money(Math.abs(cents))} {up ? "a mais" : "a menos"}
    </span>
  );
}

function AnalyticsContent() {
  const { money, hideValues } = useAppData();
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  const from = shiftMonthKey(monthKey, -(MONTHS - 1));
  const { data, loading, error, reload } = useTransactions(from, monthKey);
  const accounts = useAccounts();
  const allTransactions = useAllTransactions();
  const transfers = useAccountTransfers();

  const view = useMemo(() => {
    if (!data) return null;
    const previousKey = shiftMonthKey(monthKey, -1);
    const current = data.filter((t) => t.date.startsWith(monthKey));
    const previous = data.filter((t) => t.date.startsWith(previousKey));
    const pace = buildCumulativeExpenses(current, monthKey);
    const previousPace = buildCumulativeExpenses(previous, previousKey);
    const series = buildMonthlySeries(data, from, monthKey);
    // Só meses fechados: o mês da tela pode estar pela metade
    const withData = series.slice(0, -1).filter((p) => p.incomeCents + p.expenseCents > 0);
    const average =
      withData.length > 0
        ? Math.round(withData.reduce((a, p) => a + p.expenseCents, 0) / withData.length)
        : 0;
    const summary = calculateMonthSummary(current);
    return {
      series,
      summary,
      average,
      saved: summary.totalIncomeCents - summary.totalExpenseCents,
      pace,
      previousPace,
      days: Math.max(daysInMonth(monthKey), daysInMonth(previousKey)),
      // Mesmo dia do mês passado: comparar mês pela metade com mês cheio engana
      paceDelta:
        pace.length > 0 && previousPace.length > 0
          ? pace[pace.length - 1] - previousPace[Math.min(pace.length, previousPace.length) - 1]
          : null,
      changes: compareCategories(summary, calculateMonthSummary(previous)).slice(0, 8),
      top: current
        .filter((t) => isConventionalTransaction(t) && t.type === "expense")
        .sort((a, b) => b.amountCents - a.amountCents)
        .slice(0, 5),
      previousKey,
    };
  }, [data, monthKey, from]);

  const savingRate =
    view && view.summary.totalIncomeCents > 0
      ? Math.round((view.saved / view.summary.totalIncomeCents) * 100)
      : null;

  return (
    <AppShell title="Análises">
      <div className="mb-4 flex justify-end">
        <MonthSelector monthKey={monthKey} onChange={setMonthKey} />
      </div>

      {loading ? (
        <LoadingState />
      ) : error || !view ? (
        <ErrorState message={error ?? "Algo deu errado."} onRetry={reload} />
      ) : view.series.every((p) => p.incomeCents + p.expenseCents === 0) ? (
        <EmptyState
          sticker="furacao"
          title="Gráfico de quê, se você não me conta nada?"
          description="Lance uns gastos que eu desenho o tamanho do prejuízo."
          action={
            <Link href="/lancamentos/novo" className="btn btn-primary">
              Novo lançamento
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          {accounts.data && allTransactions.data && transfers.data ? <AccountBalanceSummary accounts={accounts.data} transactions={allTransactions.data} transfers={transfers.data} /> : null}
          <dl className="grid gap-4 sm:grid-cols-3">
            {[
              {
                label: "Gasto do mês, com pendentes",
                value: money(view.summary.totalExpenseCents),
                note:
                  view.average > 0
                    ? `Média dos meses anteriores: ${money(view.average)}`
                    : "Sem meses anteriores pra comparar",
              },
              {
                label: view.saved >= 0 ? "Sobra prevista" : "Falta prevista",
                value: money(Math.abs(view.saved)),
                note:
                  savingRate === null
                    ? "Sem receita no mês pra comparar"
                    : savingRate >= 0
                      ? `${savingRate}% do que entra fica com você`
                      : "Saindo mais do que entra",
              },
              {
                label: `Ritmo contra ${formatMonthShort(view.previousKey)}`,
                value:
                  view.paceDelta === null
                    ? "–"
                    : `${view.paceDelta > 0 ? "+" : view.paceDelta < 0 ? "−" : ""} ${money(Math.abs(view.paceDelta))}`,
                note:
                  view.paceDelta === null
                    ? "Ainda sem dias pra comparar"
                    : view.paceDelta > 0
                      ? "Gastando mais rápido, no mesmo dia do mês. Se plante."
                      : "Sem passar do ritmo, no mesmo dia do mês. Olhe, gostei.",
              },
            ].map((tile) => (
              <div key={tile.label} className="card p-5">
                <dt className="text-sm text-ink-2">{tile.label}</dt>
                <dd className="mt-1 text-2xl font-bold">{tile.value}</dd>
                <dd className="mt-1 text-xs text-ink-2">{tile.note}</dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="card min-w-0 p-5">
              <SectionTitle>Entrou x saiu, {MONTHS} meses</SectionTitle>
              <IncomeExpenseChart points={view.series} />
            </section>
            <section className="card min-w-0 p-5">
              <SectionTitle>Ritmo do estrago</SectionTitle>
              <PaceChart
                current={view.pace}
                previous={view.previousPace}
                days={view.days}
                currentLabel={formatMonthShort(monthKey)}
                previousLabel={formatMonthShort(view.previousKey)}
              />
            </section>
          </div>

          <div className="grid gap-5 xl:grid-cols-2">
            <section className="card p-5">
              <SectionTitle>Quem mudou contra {formatMonthShort(view.previousKey)}</SectionTitle>
              {view.changes.length === 0 ? (
                <p className="text-sm text-ink-2">Nenhuma despesa nos dois meses.</p>
              ) : (
                <ul className="divide-y-2 divide-hair">
                  {view.changes.map((c) => {
                    const visual = getCategoryVisual(c.categoryId);
                    const Icon = visual.icon;
                    return (
                      <li key={c.categoryId} className="flex items-center gap-3 py-2.5 text-sm">
                        <Icon className="h-4 w-4 shrink-0 text-ink-2" style={{ color: visual.color }} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{c.label}</span>
                          <span className="text-xs tabular-nums text-ink-2">
                            {money(c.previousCents)} → {money(c.currentCents)}
                          </span>
                        </span>
                        <Delta cents={c.deltaCents} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="card p-5">
              <SectionTitle>Pódio do prejuízo</SectionTitle>
              {view.top.length === 0 ? (
                <p className="text-sm text-ink-2">Nenhum gasto no mês. Aonde!</p>
              ) : (
                <ol className="divide-y-2 divide-hair">
                  {view.top.map((tx, i) => (
                    <li key={tx.id}>
                      <Link href={`/lancamentos/${tx.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:underline">
                        <span
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold ${
                            i === 0 ? "border-navy bg-gold text-navy" : "border-hair"
                          }`}
                        >
                          {i + 1}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{tx.description}</span>
                        <strong className="tabular-nums">{money(tx.amountCents)}</strong>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </div>
          {hideValues ? (
            <p className="text-center text-xs text-ink-2">Valores escondidos: as formas dos gráficos continuam visíveis.</p>
          ) : null}
        </div>
      )}
    </AppShell>
  );
}

export default function AnalyticsPage() {
  return (
    <AuthGuard>
      <AnalyticsContent />
    </AuthGuard>
  );
}
