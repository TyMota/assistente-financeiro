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
  { id: "other_income", label: "Outros", type: "income" },
  // Despesas
  { id: "food", label: "Alimentação", type: "expense" },
  { id: "clothing", label: "Vestuário", type: "expense" },
  { id: "housing", label: "Moradia", type: "expense" },
  { id: "transport", label: "Transporte", type: "expense" },
  { id: "health", label: "Saúde", type: "expense" },
  { id: "bills", label: "Contas e serviços", type: "expense" },
  { id: "leisure", label: "Lazer", type: "expense" },
  { id: "education", label: "Educação", type: "expense" },
  { id: "other_expense", label: "Outros", type: "expense" },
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
  createdAt?: string;
  updatedAt?: string;
}

export type TransactionInput = Omit<
  Transaction,
  "id" | "createdAt" | "updatedAt"
>;
