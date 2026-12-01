"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonthLabel, getCurrentMonthKey, shiftMonthKey } from "@/lib/format";

export function MonthSelector({
  monthKey,
  onChange,
}: {
  monthKey: string;
  onChange: (nextMonthKey: string) => void;
}) {
  const current = getCurrentMonthKey();
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label="Mês anterior"
        onClick={() => onChange(shiftMonthKey(monthKey, -1))}
        className="icon-btn"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>
      <span className="min-w-40 text-center text-sm font-bold" aria-live="polite">
        {formatMonthLabel(monthKey)}
      </span>
      <button
        type="button"
        aria-label="Próximo mês"
        onClick={() => onChange(shiftMonthKey(monthKey, 1))}
        className="icon-btn"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
      {monthKey !== current ? (
        <button type="button" className="chip" onClick={() => onChange(current)}>
          Mês atual
        </button>
      ) : null}
    </div>
  );
}
