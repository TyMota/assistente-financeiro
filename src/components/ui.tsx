"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { maskCurrencyInput } from "@/lib/format";
import type { BudgetState } from "@/lib/finance";

export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid gap-1 rounded-[14px] bg-inset p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-[10px] border-2 px-2 text-sm transition-colors ${
              active
                ? "border-line bg-surface font-bold text-ink"
                : "border-transparent text-ink-2 hover:text-ink"
            }`}
          >
            {opt.icon}
            <span className="truncate">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function MoneyInput({
  id,
  value,
  onChange,
  big = false,
  autoFocus = false,
  ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (masked: string) => void;
  big?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div className="relative">
      <span
        aria-hidden
        className={`pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-2 ${big ? "text-xl" : "text-sm"}`}
      >
        R$
      </span>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        autoFocus={autoFocus}
        data-autofocus={autoFocus || undefined}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(maskCurrencyInput(e.target.value))}
        placeholder="0,00"
        className={`field font-bold ${big ? "!min-h-[72px] !pl-14 !text-3xl" : "!pl-11"}`}
      />
    </div>
  );
}

const METER_FILL: Record<BudgetState, string> = {
  ok: "bg-viz-in",
  warning: "bg-gold",
  over: "bg-viz-out",
};

export function Meter({
  percent,
  state = "ok",
  label,
}: {
  percent: number;
  state?: BudgetState;
  label: string;
}) {
  const width = Math.min(100, Math.max(0, percent));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuenow={Math.round(percent)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${Math.round(percent)}%`}
      className="h-2.5 w-full overflow-hidden rounded-full bg-inset"
    >
      <div
        className={`h-full rounded-full transition-[width] duration-300 ${METER_FILL[state]}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

/** Painel modal nativo: foco preso e Esc já vêm do <dialog>. */
export function Sheet({
  open,
  onClose,
  title,
  children,
  flush = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  flush?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal foca o primeiro botão (fechar); o certo é o campo principal
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open ? (
        <div className="flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[24px] border-2 border-line bg-surface sm:rounded-[24px]">
          <div className="flex items-center justify-between gap-2 border-b-2 border-hair py-2 pl-5 pr-2">
            <h2 className="text-base font-bold">{title}</h2>
            <button type="button" aria-label="Fechar" className="icon-btn" onClick={onClose}>
              <X className="h-5 w-5" />
            </button>
          </div>
          <div
            className={`min-h-0 flex-1 overflow-y-auto ${flush ? "" : "p-5"}`}
            style={{ paddingBottom: flush ? undefined : "max(1.25rem, env(safe-area-inset-bottom))" }}
          >
            {children}
          </div>
        </div>
      ) : null}
    </dialog>
  );
}

export function SectionTitle({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex min-h-8 items-center justify-between gap-3">
      <h2 className="text-base font-bold">{children}</h2>
      {action}
    </div>
  );
}

export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div role="alert" className="rounded-xl border-2 border-bad bg-bad-soft px-4 py-3 text-sm text-bad">
      {message}
    </div>
  );
}
