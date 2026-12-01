export type TransactionType = "income" | "expense";

export type TransactionStatus = "paid" | "pending";

export interface CategoryOption {
  id: string;
  label: string;
  type: TransactionType;
}

export const CATEGORIES: readonly CategoryOption[] = [
  // Receitas
  { id: "salary", label: "Salário", type: "income" },
  { id: "freelance", label: "Freelance", type: "income" },
  { id: "investments", label: "Investimentos", type: "income" },
  { id: "other_income", label: "Outras receitas", type: "income" },
  // Despesas
  { id: "food", label: "Alimentação", type: "expense" },
  { id: "clothing", label: "Vestuário", type: "expense" },
  { id: "housing", label: "Moradia", type: "expense" },
  { id: "transport", label: "Transporte", type: "expense" },
  { id: "health", label: "Saúde", type: "expense" },
  { id: "bills", label: "Contas e serviços", type: "expense" },
  { id: "leisure", label: "Lazer", type: "expense" },
  { id: "education", label: "Educação", type: "expense" },
  { id: "other_expense", label: "Outras despesas", type: "expense" },
] as const;

export function getCategoriesByType(type: TransactionType): CategoryOption[] {
  return CATEGORIES.filter((c) => c.type === type);
}

export function getCategoryLabel(categoryId: string): string {
  return CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId;
}

export interface Transaction {
  id: string;
  description: string;
  /** Valor armazenado em centavos inteiros positivos (valor da parcela quando parcelado) */
  amountCents: number;
  type: TransactionType;
  category: string;
  /** Data no formato ISO YYYY-MM-DD */
  date: string;
  status: TransactionStatus;
  /** Metadados opcionais de parcelamento */
  installmentGroupId?: string;
  installmentIndex?: number;
  installmentTotal?: number;
  totalPurchaseCents?: number;
  /** Recorrência (mensal) que gerou este lançamento */
  recurrenceId?: string;
}

export type TransactionInput = Omit<Transaction, "id">;

/** Campos que o usuário pode alterar depois de criado */
export type TransactionFields = Partial<
  Pick<
    Transaction,
    "description" | "amountCents" | "type" | "category" | "date" | "status"
  >
>;

/** Modelo de um lançamento que se repete todo mês */
export interface Recurrence {
  id: string;
  description: string;
  amountCents: number;
  type: TransactionType;
  category: string;
  /** 1 a 31; meses curtos usam o último dia */
  dayOfMonth: number;
  /** Primeiro mês (YYYY-MM) em que vale */
  startMonth: string;
  active: boolean;
  /** Meses que o usuário apagou de propósito: não recriar */
  skippedMonths: string[];
}

export type RecurrenceInput = Omit<Recurrence, "id" | "skippedMonths">;

export interface UserSettings {
  /** Teto mensal por categoria de despesa, em centavos */
  budgets: Record<string, number>;
}

export const MAX_INSTALLMENTS = 48;
