"use client";

import Link from "next/link";
import { Check, Repeat } from "lucide-react";
import { useAppData } from "@/contexts/AppDataContext";
import { getCategoryVisual } from "@/lib/categoryMeta";
import { formatDayLabel, getTodayDateString } from "@/lib/format";
import { getCategoryLabel, Transaction } from "@/lib/types";

export function TransactionItem({
  transaction: tx,
  onToggleStatus,
  busy = false,
  showDate = true,
}: {
  transaction: Transaction;
  onToggleStatus: (tx: Transaction) => void;
  busy?: boolean;
  showDate?: boolean;
}) {
  const { money } = useAppData();
  const isIncome = tx.type === "income";
  const isPaid = tx.status === "paid";
  const today = getTodayDateString();
  const isOverdue = !isPaid && tx.date < today;

  const statusLabel = tx.creditCardId && !tx.creditCardPayment
    ? tx.date > today ? "Parcela futura" : "No crédito"
    : isPaid
    ? isIncome
      ? "Recebido"
      : "Pago"
    : isOverdue
      ? "Atrasado"
      : tx.date === today
        ? isIncome
          ? "Cai hoje"
          : "Vence hoje"
        : isIncome
          ? "A receber"
          : "A pagar";

  const visual = getCategoryVisual(tx.category);
  const Icon = visual.icon;

  return (
    <div className="flex items-center gap-0.5 pr-1 sm:gap-1 sm:pr-2">
      <Link
        href={tx.creditCardPayment ? "/cartoes" : `/lancamentos/${tx.id}`}
        className="flex min-h-[68px] min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-2.5 sm:gap-3 sm:px-3 transition-colors hover:bg-inset"
      >
        <span
          style={visual.color ? { color: visual.color, backgroundColor: `${visual.color}20` } : undefined}
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl sm:h-11 sm:w-11 ${
            isIncome ? "bg-good-soft text-good" : "bg-inset text-ink"
          }`}
        >
          <Icon className="h-5 w-5" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[13px] font-bold leading-snug sm:text-sm">{tx.description}</span>
          <span className="flex items-center gap-1.5 truncate text-xs text-ink-2">
            {tx.recurrenceId ? <Repeat className="h-3 w-3 shrink-0" aria-label="Todo mês" /> : null}
            <span className={`truncate ${showDate ? "max-sm:hidden" : ""}`}>
              {getCategoryLabel(tx.category)}
              {showDate ? " ·" : ""}
            </span>
            {showDate ? <span className="truncate">{formatDayLabel(tx.date)}</span> : null}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={`block text-[13px] font-bold tabular-nums sm:text-sm ${isIncome ? "text-good" : ""}`}>
            {isIncome ? "+" : "−"} {money(tx.amountCents)}
          </span>
          <span
            className={`text-xs ${
              isOverdue ? "font-bold text-bad" : isPaid ? "text-ink-2" : "text-warn"
            }`}
          >
            {statusLabel}
          </span>
        </span>
      </Link>

      {!tx.creditCardPayment && !tx.creditCardId ? <button
        type="button"
        disabled={busy}
        aria-pressed={isPaid}
        onClick={() => onToggleStatus(tx)}
        aria-label={
          isPaid
            ? `Marcar ${tx.description} como pendente`
            : `Marcar ${tx.description} como ${isIncome ? "recebido" : "pago"}`
        }
        title={isPaid ? "Voltar para pendente" : isIncome ? "Marcar como recebido" : "Marcar como pago"}
        className="group flex h-11 w-11 shrink-0 items-center justify-center"
      >
        <span
          className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors ${
            isPaid
              ? "border-navy bg-teal text-navy"
              : isOverdue
                ? "border-bad text-transparent group-hover:text-bad"
                : "border-hair text-transparent group-hover:border-line group-hover:text-ink-2"
          } ${busy ? "animate-pulse" : ""}`}
        >
          <Check className="h-4 w-4" strokeWidth={3} aria-hidden />
        </span>
      </button> : null}
    </div>
  );
}
