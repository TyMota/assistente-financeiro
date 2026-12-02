"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeftRight, Download, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { MonthSelector } from "@/components/MonthSelector";
import { EmptyState, ErrorState, FullScreenLoading, LoadingState } from "@/components/States";
import { TransactionItem } from "@/components/TransactionItem";
import { Segmented } from "@/components/ui";
import { useAccountTransfers, useAppData, useTransactionActions, useTransactions } from "@/contexts/AppDataContext";
import { downloadCsv } from "@/lib/exportCsv";
import { isConventionalTransaction } from "@/lib/finance";
import { formatDayLabel, getCurrentMonthKey, isValidMonthKey, normalizeText } from "@/lib/format";
import { getAllCategories, getCategoriesByType, Transaction, TransactionType } from "@/lib/types";

const STATUS_FILTERS = [
  { value: "all", label: "Tudo" },
  { value: "paid", label: "Resolvido" },
  { value: "pending", label: "Pendente" },
] as const;

function groupByDay(transactions: Transaction[]): Array<[string, Transaction[]]> {
  const days = new Map<string, Transaction[]>();
  for (const tx of transactions) {
    const list = days.get(tx.date);
    if (list) list.push(tx);
    else days.set(tx.date, [tx]);
  }
  return [...days].sort(([a], [b]) => b.localeCompare(a));
}

function TransactionsContent() {
  const { money } = useAppData();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Filtros vivem na URL: voltar da edição mantém tudo no lugar
  const monthParam = params.get("month");
  const monthKey = isValidMonthKey(monthParam) ? monthParam : getCurrentMonthKey();
  const type = params.get("type") ?? "all";
  const status = params.get("status") ?? "all";
  const category = params.get("category") ?? "all";
  const [search, setSearch] = useState(params.get("q") ?? "");

  function setParam(changes: Record<string, string | null>) {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (!value || value === "all") next.delete(key);
      else next.set(key, value);
    }
    router.replace(`${pathname}?${next}`, { scroll: false });
  }

  const { data, loading, error, reload } = useTransactions(monthKey, monthKey);
  const transferState = useAccountTransfers();
  const { data: allTransfers } = transferState;
  const visibleTransfers = (allTransfers ?? []).filter((transfer) => (type === "all" || type === "transfer") && transfer.date.startsWith(monthKey) && (status === "all" || transfer.status === status) && (!search.trim() || normalizeText(`${transfer.description} ${transfer.fromAccountName ?? ""} ${transfer.toAccountName ?? ""}`).includes(normalizeText(search.trim()))));
  const { busyId, toggleStatus } = useTransactionActions();

  const filtered = useMemo(() => {
    const q = normalizeText(search.trim());
    return (data ?? []).filter(
      (tx) =>
        (type === "all" || tx.type === type) &&
        (status === "all" || tx.status === status) &&
        (category === "all" || tx.category === category) &&
        (!q || normalizeText(tx.description).includes(q)),
    );
  }, [data, type, status, category, search]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (!isConventionalTransaction(tx)) continue;
      if (tx.type === "income") income += tx.amountCents;
      else expense += tx.amountCents;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  const hasFilters = type !== "all" || status !== "all" || category !== "all" || search !== "";
  const noResults = type === "transfer"
    ? visibleTransfers.length === 0
    : filtered.length === 0 && (type !== "all" || category !== "all" || visibleTransfers.length === 0);
  const categoryOptions =
    type === "all" ? getAllCategories() : type === "transfer" ? [] : getCategoriesByType(type as TransactionType);

  return (
    <AppShell title="Lançamentos">
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <MonthSelector monthKey={monthKey} onChange={(month) => setParam({ month })} />
          <button
            type="button"
            className="chip"
            disabled={filtered.filter((tx) => !tx.creditCardPayment).length === 0}
            onClick={() => downloadCsv(filtered.filter((tx) => !tx.creditCardPayment), `papi-${monthKey}.csv`)}
          >
            <Download className="h-4 w-4" aria-hidden />
            Exportar CSV
          </button>
        </div>

        <Segmented
          label="Tipo de lançamento"
          value={type}
          onChange={(value) => setParam({ type: value, category: null })}
          options={[
            { value: "all", label: "Todos" },
            { value: "income", label: "Entradas" },
            { value: "expense", label: "Saídas" },
            { value: "transfer", label: "Transferências" },
          ]}
        />

        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-2" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onBlur={() => setParam({ q: search })}
              placeholder="Cadê aquele gasto?"
              aria-label="Buscar por descrição"
              className="field !pl-11"
            />
          </div>
          <select
            aria-label="Categoria"
            value={category}
            disabled={type === "transfer"}
            onChange={(e) => setParam({ category: e.target.value })}
            className="field"
          >
            <option value="all">Todas as categorias</option>
            {categoryOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Situação">
          {STATUS_FILTERS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className="chip"
              aria-pressed={status === opt.value}
              onClick={() => setParam({ status: opt.value })}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {loading || transferState.loading ? (
          <LoadingState />
        ) : error || transferState.error ? (
          <ErrorState message={error ?? transferState.error ?? "Não consegui carregar as movimentações."} onRetry={() => { reload(); transferState.reload(); }} />
        ) : noResults ? (
          hasFilters && data && data.length > 0 ? (
            <EmptyState
              sticker="furacao"
              title="Procurei até embaixo do sofá"
              description="Nada com esses filtros. Ou você filtrou demais ou gastou escondido."
              action={
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setSearch("");
                    setParam({ type: null, status: null, category: null, q: null });
                  }}
                >
                  Limpar filtros
                </button>
              }
            />
          ) : (
            <EmptyState
              title="Nenhum lançamento neste mês"
              description="Não gastou nada? Aonde! Vá, conte pro Papi."
              action={
                <Link href="/lancamentos/novo" className="btn btn-primary">
                  Novo lançamento
                </Link>
              }
            />
          )
        ) : (
          <>
            {type !== "transfer" ? <dl className="card grid grid-cols-3 divide-x-2 divide-hair text-center">
              {[
                ["Entradas", totals.income],
                ["Saídas", totals.expense],
                ["Resultado", totals.net],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 px-2 py-3">
                  <dt className="text-xs text-ink-2">{label}</dt>
                  <dd className="break-words text-xs font-bold tabular-nums sm:text-sm">{money(Number(value))}</dd>
                </div>
              ))}
            </dl> : null}

            {groupByDay(filtered).map(([day, items]) => {
              const net = items.reduce(
                (acc, t) => acc + (isConventionalTransaction(t) ? (t.type === "income" ? t.amountCents : -t.amountCents) : 0),
                0,
              );
              return (
                <section key={day}>
                  <div className="mb-1.5 flex justify-between px-1 text-sm">
                    <h2 className="font-bold">{formatDayLabel(day)}</h2>
                    <span className="tabular-nums text-ink-2">
                      {net > 0 ? "+" : net < 0 ? "−" : ""} {money(Math.abs(net))}
                    </span>
                  </div>
                  <div className="card divide-y-2 divide-hair p-1">
                    {items.map((tx) => (
                      <TransactionItem
                        key={tx.id}
                        transaction={tx}
                        onToggleStatus={toggleStatus}
                        busy={busyId === tx.id}
                        showDate={false}
                      />
                    ))}
                  </div>
                </section>
              );
            })}
            {visibleTransfers.map((transfer) => (
              <section key={`transfer-${transfer.id}`} className="card flex min-h-[68px] items-center gap-3 p-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-inset text-ink-2"><ArrowLeftRight className="h-5 w-5" aria-hidden /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">Transferência entre contas</span><span className="block truncate text-xs text-ink-2">{transfer.description} · {formatDayLabel(transfer.date)} · {transfer.fromAccountName ?? "Origem"} → {transfer.toAccountName ?? "Destino"}{transfer.status === "pending" ? " · Agendada" : ""}</span></span>
                <span className="shrink-0 text-right"><span className="block text-sm font-bold tabular-nums">{money(transfer.amountCents)}</span><span className="text-xs text-ink-2">Transferência</span></span>
              </section>
            ))}
          </>
        )}
      </div>
    </AppShell>
  );
}

export default function TransactionsPage() {
  return (
    <AuthGuard>
      <Suspense fallback={<FullScreenLoading />}>
        <TransactionsContent />
      </Suspense>
    </AuthGuard>
  );
}
