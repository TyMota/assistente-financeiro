"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatMonthLabel, shiftMonthKey } from "@/lib/format";

export function MonthSelector({
  monthKey,
  onChange,
}: {
  monthKey: string;
  onChange: (nextMonthKey: string) => void;
}) {
  return (
    <div className="flex items-center justify-between rounded-full border border-slate-200/80 bg-white px-1.5 py-1 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        aria-label="Mês anterior"
        onClick={() => onChange(shiftMonthKey(monthKey, -1))}
        className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition-colors active:bg-slate-100 dark:text-slate-400 dark:active:bg-slate-800"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      <span className="text-sm font-bold tracking-tight text-slate-800 dark:text-slate-100">
        {formatMonthLabel(monthKey)}
      </span>

      <button
        type="button"
        aria-label="Próximo mês"
        onClick={() => onChange(shiftMonthKey(monthKey, 1))}
        className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 transition-colors active:bg-slate-100 dark:text-slate-400 dark:active:bg-slate-800"
      >
        <ChevronRight className="h-5 w-5" />
      </button>
    </div>
  );
}
