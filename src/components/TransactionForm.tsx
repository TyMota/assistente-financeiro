"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import {
  centsToInputString,
  getTodayDateString,
  isValidDateString,
  parseCurrencyToCents,
} from "@/lib/format";
import {
  getCategoriesByType,
  Transaction,
  TransactionInput,
  TransactionStatus,
  TransactionType,
} from "@/lib/types";

interface TransactionFormProps {
  initialData?: Transaction;
  onSubmit: (data: TransactionInput) => Promise<void>;
  onDelete?: () => Promise<void>;
  submitLabel: string;
}

export function TransactionForm({
  initialData,
  onSubmit,
  onDelete,
  submitLabel,
}: TransactionFormProps) {
  const [type, setType] = useState<TransactionType>(initialData?.type ?? "expense");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [amountText, setAmountText] = useState(
    initialData ? centsToInputString(initialData.amountCents) : "",
  );
  const [category, setCategory] = useState(
    initialData?.category ?? getCategoriesByType(initialData?.type ?? "expense")[0].id,
  );
  const [date, setDate] = useState(initialData?.date ?? getTodayDateString());
  const [status, setStatus] = useState<TransactionStatus>(
    initialData?.status ?? "paid",
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const categories = getCategoriesByType(type);

  function handleTypeChange(nextType: TransactionType) {
    setType(nextType);
    const nextCategories = getCategoriesByType(nextType);
    if (!nextCategories.some((c) => c.id === category)) {
      setCategory(nextCategories[0].id);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedDesc = description.trim();
    if (!trimmedDesc) {
      setError("Informe a descrição do lançamento.");
      return;
    }

    const amountCents = parseCurrencyToCents(amountText);
    if (amountCents === null) {
      setError("Informe um valor válido maior que zero (ex: 49,90).");
      return;
    }

    if (!isValidDateString(date)) {
      setError("Informe uma data válida.");
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        description: trimmedDesc,
        amountCents,
        type,
        category,
        date,
        status,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível salvar o lançamento.",
      );
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!onDelete) return;
    setSubmitting(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível excluir o lançamento.",
      );
      setSubmitting(false);
      setConfirmingDelete(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Tipo: Receita ou Despesa */}
      <div>
        <span className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">
          Tipo
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleTypeChange("expense")}
            className={`min-h-12 rounded-xl border text-base font-semibold transition-colors ${
              type === "expense"
                ? "border-rose-600 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-500/15 dark:text-rose-300"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            Despesa
          </button>
          <button
            type="button"
            onClick={() => handleTypeChange("income")}
            className={`min-h-12 rounded-xl border text-base font-semibold transition-colors ${
              type === "income"
                ? "border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            Receita
          </button>
        </div>
      </div>

      {/* Descrição */}
      <div>
        <label
          htmlFor="tx-description"
          className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
        >
          Descrição
        </label>
        <input
          id="tx-description"
          type="text"
          required
          maxLength={120}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={type === "income" ? "Ex: Salário mensal" : "Ex: Supermercado"}
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-400"
        />
      </div>

      {/* Valor */}
      <div>
        <label
          htmlFor="tx-amount"
          className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
        >
          Valor (R$)
        </label>
        <input
          id="tx-amount"
          type="text"
          inputMode="decimal"
          required
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          placeholder="0,00"
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-400"
        />
      </div>

      {/* Categoria */}
      <div>
        <label
          htmlFor="tx-category"
          className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
        >
          Categoria
        </label>
        <select
          id="tx-category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        >
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Data */}
      <div>
        <label
          htmlFor="tx-date"
          className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300"
        >
          Data
        </label>
        <input
          id="tx-date"
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-base text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
        />
      </div>

      {/* Status */}
      <div>
        <span className="mb-2 block text-sm font-medium text-slate-700 dark:text-slate-300">
          Status
        </span>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setStatus("paid")}
            className={`min-h-12 rounded-xl border text-base font-medium transition-colors ${
              status === "paid"
                ? "border-emerald-600 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-500/15 dark:text-emerald-300"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            {type === "income" ? "Recebido" : "Pago"}
          </button>
          <button
            type="button"
            onClick={() => setStatus("pending")}
            className={`min-h-12 rounded-xl border text-base font-medium transition-colors ${
              status === "pending"
                ? "border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-500/15 dark:text-amber-300"
                : "border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            Pendente
          </button>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
        >
          {error}
        </div>
      ) : null}

      <div className="space-y-3 pt-2">
        <button
          type="submit"
          disabled={submitting}
          className="min-h-12 w-full rounded-xl bg-emerald-600 px-4 text-base font-semibold text-white shadow-sm active:bg-emerald-700 disabled:opacity-60"
        >
          {submitting ? "Salvando..." : submitLabel}
        </button>

        {onDelete ? (
          confirmingDelete ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <p className="mb-3 text-center text-sm font-medium text-rose-800">
                Confirmar exclusão deste lançamento?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDelete}
                  className="min-h-11 rounded-xl bg-rose-600 text-sm font-semibold text-white active:bg-rose-700"
                >
                  Excluir
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmingDelete(true)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 text-base font-semibold text-rose-600 active:bg-rose-50"
            >
              <Trash2 className="h-4 w-4" />
              <span>Excluir lançamento</span>
            </button>
          )
        ) : null}
      </div>
    </form>
  );
}
