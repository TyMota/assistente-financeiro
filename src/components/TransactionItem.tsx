"use client";

import Link from "next/link";
import { CheckCircle2, Clock, Pencil } from "lucide-react";
import { getCategoryVisual } from "@/lib/categoryMeta";
import {
  formatCurrencyFromCents,
  formatDateBR,
  getTodayDateString,
} from "@/lib/format";
import { getCategoryLabel, Transaction } from "@/lib/types";

export function TransactionItem({
  transaction,
  onToggleStatus,
  busy = false,
}: {
  transaction: Transaction;
  onToggleStatus?: (tx: Transaction) => void;
  busy?: boolean;
}) {
  const isIncome = transaction.type === "income";
  const isPaid = transaction.status === "paid";
  const today = getTodayDateString();
  const isOverdue = !isIncome && !isPaid && transaction.date < today;
  const isDueToday = !isIncome && !isPaid && transaction.date === today;

  const visual = getCategoryVisual(transaction.category);
  const CategoryIcon = visual.icon;

  const statusLabel = isPaid
    ? isIncome
      ? "Recebido"
      : "Pago"
    : isOverdue
      ? "Atrasado"
      : isDueToday
        ? "Vence hoje"
        : "Pendente";

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white p-3.5 transition-colors dark:border-slate-800 dark:bg-slate-900">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl ${visual.bgClass} ${visual.textClass}`}
        >
          <CategoryIcon className="h-4.5 w-4.5" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold tracking-tight text-slate-900 dark:text-white">
            {transaction.description}
          </p>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span>{getCategoryLabel(transaction.category)}</span>
            <span aria-hidden="true">•</span>
            <span>{formatDateBR(transaction.date)}</span>
            {transaction.installmentTotal && transaction.totalPurchaseCents ? (
              <>
                <span aria-hidden="true">•</span>
                <span className="font-medium text-slate-600 dark:text-slate-300">
                  Total {formatCurrencyFromCents(transaction.totalPurchaseCents)}
                </span>
              </>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <div className="text-right">
          <p
            className={`text-sm font-bold tracking-tight tabular-nums ${
              isIncome
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-slate-900 dark:text-white"
            }`}
          >
            {isIncome ? "+" : "-"} {formatCurrencyFromCents(transaction.amountCents)}
          </p>

          {onToggleStatus ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => onToggleStatus(transaction)}
              className={`mt-1 inline-flex min-h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold transition-colors ${
                isPaid
                  ? "bg-emerald-50 text-emerald-700 active:bg-emerald-100 dark:bg-emerald-500/15 dark:text-emerald-400"
                  : isOverdue
                    ? "bg-rose-50 text-rose-700 active:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-400"
                    : "bg-amber-50 text-amber-700 active:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-400"
              }`}
              aria-label={`Alternar status de ${transaction.description}`}
            >
              {isPaid ? (
                <CheckCircle2 className="h-3 w-3" />
              ) : (
                <Clock className="h-3 w-3" />
              )}
              <span>{statusLabel}</span>
            </button>
          ) : (
            <span
              className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                isPaid
                  ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400"
                  : isOverdue
                    ? "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-400"
                    : "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400"
              }`}
            >
              {statusLabel}
            </span>
          )}
        </div>

        <Link
          href={`/lancamentos/${transaction.id}`}
          aria-label={`Editar ${transaction.description}`}
          className="flex h-11 w-10 items-center justify-center rounded-xl text-slate-400 active:bg-slate-100 active:text-slate-700 dark:text-slate-500 dark:active:bg-slate-800 dark:active:text-slate-200"
        >
          <Pencil className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
