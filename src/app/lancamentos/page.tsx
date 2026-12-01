"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { MonthSelector } from "@/components/MonthSelector";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { TransactionItem } from "@/components/TransactionItem";
import { useAuth } from "@/contexts/AuthContext";
import { formatCurrencyFromCents, getCurrentMonthKey } from "@/lib/format";
import {
  listTransactionsByMonth,
  toggleTransactionStatus,
} from "@/lib/transactions";
import {
  CATEGORIES,
  Transaction,
  TransactionStatus,
  TransactionType,
} from "@/lib/types";

type TypeFilter = "all" | TransactionType;
type StatusFilter = "all" | TransactionStatus;

function TransactionsContent() {
  const { user } = useAuth();
  const searchParams = useSearchParams();

  const initialMonth = searchParams.get("month");
  const initialCategory = searchParams.get("category") ?? "all";

  const [monthKey, setMonthKey] = useState(() =>
    initialMonth && /^\d{4}-\d{2}$/.test(initialMonth)
      ? initialMonth
      : getCurrentMonthKey(),
  );
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState("");

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadMonth = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const items = await listTransactionsByMonth(user.uid, monthKey);
      setTransactions(items);
    } catch {
      setError("Não foi possível carregar os lançamentos.");
    } finally {
      setLoading(false);
    }
  }, [user, monthKey]);

  useEffect(() => {
    void loadMonth();
  }, [loadMonth]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (categoryFilter !== "all" && tx.category !== categoryFilter) {
        return false;
      }
      if (q && !tx.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [transactions, typeFilter, statusFilter, categoryFilter, searchQuery]);

  const filteredTotals = useMemo(() => {
    let incomeCents = 0;
    let expenseCents = 0;
    for (const tx of filtered) {
      if (tx.type === "income") incomeCents += tx.amountCents;
      else expenseCents += tx.amountCents;
    }
    return {
      incomeCents,
      expenseCents,
      netCents: incomeCents - expenseCents,
    };
  }, [filtered]);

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
    <AppShell title="Lançamentos">
      <div className="space-y-4">
        <MonthSelector monthKey={monthKey} onChange={setMonthKey} />

        {/* Busca por descrição */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por descrição..."
            aria-label="Buscar lançamentos"
            className="min-h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 text-base text-slate-800 outline-none focus:border-emerald-600 dark:border-slate-800 dark:bg-slate-900 dark:text-white dark:placeholder-slate-400"
          />
        </div>

        {/* Filtros por tipo, status e categoria */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div>
            <label
              htmlFor="filter-type"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Tipo
            </label>
            <select
              id="filter-type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none focus:border-emerald-600 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">Todos</option>
              <option value="income">Receitas</option>
              <option value="expense">Despesas</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-status"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none focus:border-emerald-600 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">Todos</option>
              <option value="paid">Pago / Recebido</option>
              <option value="pending">Pendente</option>
            </select>
          </div>

          <div className="col-span-2 sm:col-span-1">
            <label
              htmlFor="filter-category"
              className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"
            >
              Categoria
            </label>
            <select
              id="filter-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-base text-slate-800 outline-none focus:border-emerald-600 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            >
              <option value="all">Todas</option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Resumo do filtro atual */}
        {!loading && !error && transactions.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <span>
              <strong className="text-slate-900 dark:text-white">
                {filtered.length}
              </strong>{" "}
              {filtered.length === 1 ? "lançamento" : "lançamentos"}
            </span>
            <span className="font-semibold tabular-nums text-slate-900 dark:text-white">
              Resultado: {formatCurrencyFromCents(filteredTotals.netCents)}
            </span>
          </div>
        ) : null}

        {loading ? (
          <LoadingState label="Carregando lançamentos..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadMonth} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="Nenhum lançamento encontrado"
            description={
              transactions.length === 0
                ? "Você ainda não registrou receitas ou despesas neste mês."
                : "Tente ajustar os filtros ou a busca."
            }
            action={
              transactions.length === 0 ? (
                <Link
                  href="/lancamentos/novo"
                  className="inline-flex min-h-11 items-center rounded-xl bg-emerald-600 px-5 text-sm font-semibold text-white active:bg-emerald-700"
                >
                  Novo lançamento
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setTypeFilter("all");
                    setStatusFilter("all");
                    setCategoryFilter("all");
                    setSearchQuery("");
                  }}
                  className="inline-flex min-h-11 items-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 active:bg-slate-50"
                >
                  Limpar filtros
                </button>
              )
            }
          />
        ) : (
          <div className="space-y-2.5">
            {filtered.map((tx) => (
              <TransactionItem
                key={tx.id}
                transaction={tx}
                onToggleStatus={handleToggleStatus}
                busy={busyId === tx.id}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function TransactionsPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="flex min-h-[100dvh] items-center justify-center bg-slate-50">
            <LoadingState label="Carregando..." />
          </div>
        }
      >
        <TransactionsContent />
      </Suspense>
    </AuthGuard>
  );
}
