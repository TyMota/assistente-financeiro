import { isValidDateString, isValidMonthKey } from "../format";
import type { Recurrence, Transaction, UserSettings } from "../types";

type Raw = Record<string, unknown>;

/** Converte um documento cru (Firestore ou localStorage) em Transaction. */
export function toTransaction(id: string, data: Raw): Transaction {
  const tx: Transaction = {
    id,
    description: String(data.description ?? ""),
    amountCents: Number(data.amountCents ?? 0),
    type: data.type === "income" ? "income" : "expense",
    category: String(data.category ?? "other_expense"),
    date: String(data.date ?? ""),
    status: data.status === "paid" ? "paid" : "pending",
  };
  if (typeof data.installmentGroupId === "string")
    tx.installmentGroupId = data.installmentGroupId;
  if (typeof data.installmentIndex === "number")
    tx.installmentIndex = data.installmentIndex;
  if (typeof data.installmentTotal === "number")
    tx.installmentTotal = data.installmentTotal;
  if (typeof data.totalPurchaseCents === "number")
    tx.totalPurchaseCents = data.totalPurchaseCents;
  if (typeof data.recurrenceId === "string") tx.recurrenceId = data.recurrenceId;
  if (typeof data.accountId === "string") tx.accountId = data.accountId;
  if (typeof data.creditCardId === "string") tx.creditCardId = data.creditCardId;
  if (data.creditCardPayment === true) tx.creditCardPayment = true;
  if (typeof data.creditCardInvoiceKey === "string") tx.creditCardInvoiceKey = data.creditCardInvoiceKey;
  if (data.investmentCashImpact === true) tx.investmentCashImpact = true;
  return tx;
}

export function toRecurrence(id: string, data: Raw): Recurrence {
  const startMonth = String(data.startMonth ?? "");
  return {
    id,
    description: String(data.description ?? ""),
    amountCents: Number(data.amountCents ?? 0),
    type: data.type === "income" ? "income" : "expense",
    category: String(data.category ?? "other_expense"),
    ...(typeof data.accountId === "string" ? { accountId: data.accountId } : {}),
    dayOfMonth: Math.min(31, Math.max(1, Number(data.dayOfMonth ?? 1))),
    // Sem mês válido a recorrência nunca dispara
    startMonth: isValidMonthKey(startMonth) ? startMonth : "9999-12",
    active: data.active !== false,
    skippedMonths: Array.isArray(data.skippedMonths)
      ? data.skippedMonths.map(String)
      : [],
  };
}

export function toSettings(data: Raw | null | undefined): UserSettings {
  const budgets: Record<string, number> = {};
  const raw = data?.budgets;
  if (raw && typeof raw === "object") {
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === "number" && Number.isInteger(value) && value > 0) {
        budgets[key] = value;
      }
    }
  }
  return {
    budgets,
    ...(typeof data?.defaultCreditCardId === "string" || data?.defaultCreditCardId === null
      ? { defaultCreditCardId: data.defaultCreditCardId }
      : {}),
  };
}

/** Remove chaves undefined: o Firestore as rejeita. */
export function compact<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined),
  ) as Partial<T>;
}

export function assertValidTransaction(tx: {
  description: string;
  amountCents: number;
  date: string;
  category: string;
}): void {
  const description = tx.description.trim();
  if (!description) throw new Error("Faltou a descrição. Eu não adivinho.");
  if (description.length > 120)
    throw new Error("Descrição muito longa (máximo de 120 caracteres).");
  if (!Number.isSafeInteger(tx.amountCents) || tx.amountCents <= 0)
    throw new Error("Informe um valor maior que zero.");
  if (!isValidDateString(tx.date)) throw new Error("Informe uma data válida.");
  if (!tx.category) throw new Error("Escolha uma categoria.");
}
