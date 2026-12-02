"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Clock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AccountBalanceSummary } from "@/components/AccountBalanceSummary";
import { AuthGuard } from "@/components/AuthGuard";
import { PapiStage } from "@/components/ChatPanel";
import { MonthSelector } from "@/components/MonthSelector";
import { CHAOS_STICKER, Sticker } from "@/components/Papi";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { TransactionItem } from "@/components/TransactionItem";
import { Meter, SectionTitle } from "@/components/ui";
import { useAccountTransfers, useAccounts, useAllTransactions, useAppData, useCreditCards, useSettings, useTransactionActions, useTransactions } from "@/contexts/AppDataContext";
import { getCategoryVisual } from "@/lib/categoryMeta";
import {
  calculateBudgets,
  calculateChaos,
  calculateDailyAllowance,
  calculateMonthSummary,
  findOverdueBefore,
  sum,
  type Chaos,
  type DailyAllowance,
  type MonthSummary,
} from "@/lib/finance";
import { getCurrentMonthKey, getTodayDateString, shiftMonthKey } from "@/lib/format";
import { allowanceLine, budgetLine, CHAOS_COPY, chaosLine, greeting } from "@/lib/papiVoice";
import { calculateCreditCardAvailableLimit, calculateCreditCardInvoices } from "@/lib/creditCards";

function BalanceCard({ summary }: { summary: MonthSummary }) {
  const { money } = useAppData();
  const ratio = summary.expenseRatioPercent;
  return (
    <section className="pop relative flex flex-col justify-between overflow-hidden bg-navy p-5 text-cream">
      <div>
        <h2 className="text-sm text-cream/75">Saldo realizado no mês</h2>
        <p className="mt-1 break-words text-[clamp(2rem,4vw,2.5rem)] font-bold leading-tight">
          {money(summary.balanceCents)}
        </p>
        <p className="mt-1 text-sm text-cream/75">
          Previsão de fechar em{" "}
          <strong className={summary.projectedBalanceCents < 0 ? "text-[#ff938c]" : "text-gold"}>
            {money(summary.projectedBalanceCents)}
          </strong>
        </p>
      </div>

      <dl className="mt-5 grid grid-cols-2 gap-x-2 gap-y-4 border-t-2 border-white/15 pt-4 text-[13px] sm:gap-x-4 sm:text-sm">
        {[
          { label: "Entrou", value: summary.paidIncomeCents, icon: ArrowDownLeft, tone: "bg-teal" },
          { label: "Saiu", value: summary.paidExpenseCents, icon: ArrowUpRight, tone: "bg-coral" },
          { label: "Falta entrar", value: summary.pendingIncomeCents, icon: Clock, tone: "bg-white/20 !text-cream" },
          { label: "Falta pagar", value: summary.pendingExpenseCents, icon: Clock, tone: "bg-white/20 !text-cream" },
        ].map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <span className={`flex h-7 w-7 sm:h-9 sm:w-9 shrink-0 items-center justify-center rounded-lg text-navy ${tone}`}>
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <dt className="text-xs text-cream/75">{label}</dt>
              <dd className="break-words font-bold">{money(value)}</dd>
            </div>
          </div>
        ))}
      </dl>
      {ratio !== null ? (
        <p className="mt-4 text-xs text-cream/75">
          {ratio > 100
            ? `Você já gastou ${ratio}% do que entrou. Como, é que eu queria saber.`
            : `${ratio}% do que entrou já foi embora.`}
        </p>
      ) : null}
    </section>
  );
}

function AllowanceCard({ allowance, summary }: { allowance: DailyAllowance; summary: MonthSummary }) {
  const { money, hideValues } = useAppData();
  return (
    <section className="pop bg-cream p-5 text-navy">
      <h2 className="text-sm">Dá pra gastar por dia</h2>
      <p className="mt-1 text-4xl font-bold leading-tight">{money(allowance.perDayCents)}</p>
      <p className="mt-3 text-sm font-bold">
        {hideValues ? "Escondeu, foi? Tem gente olhando ou é medo do número?" : allowanceLine(allowance)}
      </p>
      <details className="relative mt-3 text-sm">
        <summary className="inline-flex min-h-9 items-center underline underline-offset-4">
          Como cheguei nisso
        </summary>
        <dl className="mt-2 space-y-1.5 rounded-xl bg-white p-3 text-[13px] tabular-nums">
          {[
            ["Previsão de fechamento", money(summary.projectedBalanceCents)],
            ...(allowance.overdueBeforeCents > 0
              ? [["Atrasados de outros meses", `− ${money(allowance.overdueBeforeCents)}`]]
              : []),
            ["Dias restantes, com hoje", `÷ ${allowance.daysLeft}`],
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3">
              <dt>{label}</dt>
              <dd className="font-bold">{value}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}

function ChaosCard({ chaos, seed }: { chaos: Chaos; seed: string }) {
  const { hideValues } = useAppData();
  return (
    <section className="card flex items-center gap-4 p-5">
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm text-ink-2">Caosômetro</h2>
          {chaos.level !== "empty" ? (
            <span className="text-xs tabular-nums text-ink-2">{chaos.score} de 100</span>
          ) : null}
        </div>
        <p className="mt-0.5 text-lg font-bold leading-snug">{CHAOS_COPY[chaos.level].title}</p>
        <div className="mt-2.5">
          <Meter
            percent={chaos.score}
            state={chaos.score >= 75 ? "over" : chaos.score >= 30 ? "warning" : "ok"}
            label="Nível de caos do mês"
          />
        </div>
        <p className="mt-2.5 text-sm">{chaosLine(chaos, seed)}</p>
        {chaos.reasons.length > 0 && !hideValues ? (
          <p className="mt-1 text-xs text-ink-2">Pesou: {chaos.reasons.join(", ")}.</p>
        ) : null}
      </div>
      <Sticker name={CHAOS_STICKER[chaos.level]} width={88} className="hidden shrink-0 sm:block" />
    </section>
  );
}

function DashboardContent() {
  const { money } = useAppData();
  const [monthKey, setMonthKey] = useState(getCurrentMonthKey);
  // Três meses para trás: contas esquecidas continuam aparecendo
  const { data, loading, error, reload } = useTransactions(shiftMonthKey(monthKey, -3), monthKey);
  const accounts = useAccounts();
  const allTransactions = useAllTransactions();
  const transfers = useAccountTransfers();
  const creditCards = useCreditCards();
  const { data: settings } = useSettings();
  const { busyId, toggleStatus } = useTransactionActions();
  const [hello, setHello] = useState("");

  useEffect(() => setHello(greeting(new Date().getHours())), []);

  const isCurrent = monthKey === getCurrentMonthKey();
  const view = useMemo(() => {
    if (!data) return null;
    const month = data.filter((t) => t.date.startsWith(monthKey));
    const summary = calculateMonthSummary(month);
    const overdueBefore = isCurrent ? findOverdueBefore(data, monthKey) : [];
    const budgets = calculateBudgets(summary, settings?.budgets ?? {});
    const today = getTodayDateString();
    const overdueCount =
      overdueBefore.length + summary.upcomingPendingExpenses.filter((t) => t.date < today).length;
    return {
      month,
      summary,
      budgets,
      overdueBefore,
      toPay: [...overdueBefore, ...summary.upcomingPendingExpenses],
      allowance: calculateDailyAllowance(summary, monthKey, overdueBefore),
      chaos: calculateChaos({ summary, budgets, overdueCount }),
    };
  }, [data, settings, monthKey, isCurrent]);

  return (
    <AppShell title="Resumo" hasInlineChat>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(290px,1fr)]">
        <PapiStage greeting={hello} />

        <div className="min-w-0 space-y-4">
          <div className="flex justify-center">
            <MonthSelector monthKey={monthKey} onChange={setMonthKey} />
          </div>
          {loading ? (
            <LoadingState />
          ) : error || !view ? (
            <ErrorState message={error ?? "Algo deu errado."} onRetry={reload} />
          ) : (
            <>
                {accounts.data && allTransactions.data && transfers.data ? <AccountBalanceSummary accounts={accounts.data} transactions={allTransactions.data} transfers={transfers.data} /> : null}
                {creditCards.data?.length && allTransactions.data ? <section className="card p-4"><SectionTitle action={<Link href="/cartoes" className="text-sm font-bold text-good">Ver cartões</Link>}>Cartões de crédito</SectionTitle><ul className="divide-y-2 divide-hair">{creditCards.data.map((card) => { const available = calculateCreditCardAvailableLimit(card, allTransactions.data!); const nextInvoice = calculateCreditCardInvoices(card, allTransactions.data!).filter((invoice) => invoice.remainingCents > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate))[0]; return <li key={card.id} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1 truncate font-bold">{card.name} · {card.brand}{card.archived ? " · Arquivado" : ""}</span><span className="text-right"><strong className="block tabular-nums">{money(available)}</strong><span className="text-xs text-ink-2">disponível{nextInvoice ? ` · fatura ${money(nextInvoice.remainingCents)}` : ""}</span></span></li>; })}</ul></section> : null}
                <BalanceCard summary={view.summary} />
                {view.allowance && view.month.length > 0 ? (
                  <AllowanceCard allowance={view.allowance} summary={view.summary} />
                ) : view.allowance ? (
                  <section className="pop bg-cream p-5 text-navy">
                    <h2 className="text-lg font-bold">Cadê o salário?</h2>
                    <p className="mt-1 text-sm">
                      Diga o que entrou e o que saiu, que eu digo quanto você ainda pode aprontar por dia.
                    </p>
                  </section>
                ) : null}
            </>
          )}
        </div>
      </div>

      {view ? (
        <div className="mt-6 space-y-5">
          <ChaosCard chaos={view.chaos} seed={monthKey} />

          {view.month.length === 0 && view.toPay.length === 0 ? (
                <EmptyState
                  title="Mês novinho, sem um arranhão"
                  description="Aproveite, que dura pouco. Conte pro Papi ou lance na mão."
                  action={
                    <Link href="/lancamentos/novo" className="btn btn-primary">
                      Novo lançamento
                    </Link>
                  }
                />
          ) : (
            <div className="grid items-start gap-5 lg:grid-cols-2">
                  <section>
                    <SectionTitle
                      action={
                        view.toPay.length > 0 ? (
                          <span className="text-sm text-ink-2">
                            Total <strong className="text-ink">{money(sum(view.toPay))}</strong>
                          </span>
                        ) : null
                      }
                    >
                      Boletos na fila
                    </SectionTitle>
                    {view.toPay.length === 0 ? (
                      <div className="card p-5 text-sm text-ink-2">
                        Nada pra pagar. Desconfie, viu?
                      </div>
                    ) : (
                      <div className="card divide-y-2 divide-hair p-1">
                        {view.toPay.slice(0, 6).map((tx) => (
                          <TransactionItem
                            key={tx.id}
                            transaction={tx}
                            onToggleStatus={toggleStatus}
                            busy={busyId === tx.id}
                          />
                        ))}
                        {view.toPay.length > 6 ? (
                          <Link
                            href={`/lancamentos?month=${monthKey}&status=pending&type=expense`}
                            className="flex min-h-12 items-center justify-center text-sm font-bold text-good"
                          >
                            Ver mais {view.toPay.length - 6}
                          </Link>
                        ) : null}
                      </div>
                    )}
                  </section>

              <div className="space-y-5">
                    <section className="card p-5">
                      <SectionTitle
                        action={
                          <Link href="/analises" className="text-sm font-bold text-good">
                            Análises
                          </Link>
                        }
                      >
                        Pra onde foi
                      </SectionTitle>
                      {view.summary.expenseByCategory.length === 0 ? (
                        <p className="text-sm text-ink-2">Nenhuma despesa. Juízo ou migué?</p>
                      ) : (
                        <ul className="space-y-1">
                          {view.summary.expenseByCategory.slice(0, 6).map((cat) => {
                            const visual = getCategoryVisual(cat.categoryId);
                            const Icon = visual.icon;
                            return (
                              <li key={cat.categoryId}>
                                <Link
                                  href={`/lancamentos?month=${monthKey}&category=${cat.categoryId}`}
                                  className="-mx-2 block rounded-xl px-2 py-2 hover:bg-inset"
                                >
                                  <span className="mb-1.5 flex items-center gap-2 text-sm">
                                    <Icon className="h-4 w-4 shrink-0 text-ink-2" style={{ color: visual.color }} aria-hidden />
                                    <span className="min-w-0 flex-1 truncate">{cat.label}</span>
                                    <strong className="tabular-nums">{money(cat.totalCents)}</strong>
                                    <span className="w-10 text-right text-xs tabular-nums text-ink-2">
                                      {cat.percentage}%
                                    </span>
                                  </span>
                                  <span className="block h-2 overflow-hidden rounded-full bg-inset">
                                    <span
                                      className="block h-full rounded-full bg-viz-in"
                                      style={{ width: `${cat.percentage}%` }}
                                    />
                                  </span>
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>

                    <section className="card p-5">
                      <SectionTitle
                        action={
                          <Link href="/planejamento" className="text-sm font-bold text-good">
                            {view.budgets.length ? "Ajustar" : "Criar teto"}
                          </Link>
                        }
                      >
                        Tetos do mês
                      </SectionTitle>
                      {view.budgets.length === 0 ? (
                        <p className="text-sm text-ink-2">
                          Sem teto, você gasta até onde a vista alcança. Mande no chat:
                          “teto de lazer 300”.
                        </p>
                      ) : (
                        <ul className="space-y-4">
                          {view.budgets.slice(0, 4).map((b) => (
                            <li key={b.categoryId}>
                              <div className="mb-1.5 flex justify-between gap-2 text-sm">
                                <span className="truncate">{b.label}</span>
                                <span className="shrink-0 tabular-nums text-ink-2">
                                  <strong className="text-ink">{money(b.spentCents)}</strong> de{" "}
                                  {money(b.limitCents)}
                                </span>
                              </div>
                              <Meter percent={b.percentage} state={b.state} label={`Teto de ${b.label}`} />
                              <p className={`mt-1 text-xs ${b.state === "over" ? "font-bold text-bad" : "text-ink-2"}`}>
                                <BudgetText budget={b} />
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </AppShell>
  );
}

function BudgetText({ budget }: { budget: Parameters<typeof budgetLine>[0] }) {
  const { hideValues } = useAppData();
  return <>{hideValues ? `${budget.percentage}% usado` : budgetLine(budget)}</>;
}

export default function HomePage() {
  return (
    <AuthGuard>
      <DashboardContent />
    </AuthGuard>
  );
}
