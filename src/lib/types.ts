export type TransactionType = "income" | "expense";

export type TransactionStatus = "paid" | "pending";
export type FinancialAccountType = string;
export interface AccountTypeOption {
  id: FinancialAccountType;
  label: string;
  color: string;
  icon: string;
  isDeleted?: boolean;
}
export interface FinancialAccount {
  id: string;
  name: string;
  icon: string;
  initialBalanceCents: number;
  type: FinancialAccountType;
  isDefault: boolean;
}
export interface AccountTransfer {
  id: string;
  description: string;
  amountCents: number;
  fromAccountId: string;
  toAccountId: string;
  date: string;
  status: TransactionStatus;
  fromAccountName?: string;
  toAccountName?: string;
}
export type CreditCardBrand = "Visa" | "Mastercard" | "Elo" | "American Express" | "Hipercard" | "Outra";
export interface CreditCard {
  id: string;
  name: string;
  brand: CreditCardBrand;
  icon: string;
  limitCents: number;
  closingDay: number;
  dueDay: number;
  paymentAccountId: string;
  isDefault: boolean;
  limitUsedCents?: number;
  invoiceTotalsCents?: Record<string, number>;
  invoicePaidCents?: Record<string, number>;
  archived?: boolean;
}
export const FINANCIAL_ACCOUNT_TYPES: ReadonlyArray<AccountTypeOption> = [
  { id: "checking", label: "Conta corrente", color: "#2563eb", icon: "Landmark" },
  { id: "cash", label: "Carteira", color: "#059669", icon: "Wallet" },
  { id: "other", label: "Outros", color: "#64748b", icon: "CircleDollarSign" },
  { id: "investment", label: "Investimento", color: "#7c3aed", icon: "TrendingUp" },
];
let accountTypeRegistry: AccountTypeOption[] | null = null;
export function setAccountTypeRegistry(types: AccountTypeOption[] | null) { accountTypeRegistry = types; }
export function getAccountTypeOptions(): AccountTypeOption[] { return accountTypeRegistry ?? [...FINANCIAL_ACCOUNT_TYPES]; }
export const INVESTMENT_ACCOUNT_TYPE_ID = "investment";
export const INVESTMENT_CATEGORY_ID = "investment";

export interface CategoryOption {
  id: string;
  label: string;
  type: TransactionType;
  color?: string;
  icon?: string;
}

let categoryRegistry: CategoryOption[] | null = null;
export function setCategoryRegistry(categories: CategoryOption[] | null) { categoryRegistry = categories; }
export function getAllCategories(): CategoryOption[] { return categoryRegistry ?? [...CATEGORIES]; }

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
  { id: INVESTMENT_CATEGORY_ID, label: "Investimento", type: "expense" },
] as const;

export function getCategoriesByType(type: TransactionType): CategoryOption[] {
  return getAllCategories().filter((c) => c.type === type);
}

export function getCategoryLabel(categoryId: string): string {
  if (categoryId === "credit_card_payment") return "Pagamento de fatura";
  return getAllCategories().find((c) => c.id === categoryId)?.label ?? categoryId;
}

export interface Transaction {
  id: string;
  description: string;
  /** Valor armazenado em centavos inteiros positivos (valor da parcela quando parcelado) */
  amountCents: number;
  type: TransactionType;
  category: string;
  /** Ausente nos registros legados; novas movimentações sempre exigem conta. */
  accountId?: string;
  /** Compra no cartão: despesa de relatório que não debita a conta bancária. */
  creditCardId?: string;
  /** Pagamento de fatura: débito bancário excluído das despesas para evitar duplicidade. */
  creditCardPayment?: boolean;
  creditCardInvoiceKey?: string;
  /** Compra/venda ligada à carteira: altera o caixa da conta, sem virar receita/despesa. */
  investmentCashImpact?: boolean;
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

export type InvestmentAssetType = "stock" | "fii";
export interface InvestmentAsset {
  id: string; ticker: string; name: string; type: InvestmentAssetType;
  quantity: number; averagePriceCents: number; acquiredAt: string;
  quotePriceCents?: number; quoteChangeCents?: number; quoteChangePercent?: number;
  quoteUpdatedAt?: string; quoteStatus?: "delayed" | "unavailable";
}
export interface InvestmentOperation {
  id: string; assetId: string; ticker: string; type: "buy" | "sell";
  quantity: number; unitPriceCents: number; date: string; accountId: string;
  cashTransactionId: string;
}
export interface InvestmentDividend {
  id: string; assetId: string; ticker: string; amountCents: number;
  date: string; accountId: string; cashTransactionId: string;
}

export type TransactionInput = Omit<Transaction, "id">;

/** Campos que o usuário pode alterar depois de criado */
export type TransactionFields = Partial<
  Pick<
    Transaction,
    "description" | "amountCents" | "type" | "category" | "date" | "status"
  >
> & { accountId?: string | null; creditCardId?: string | null; creditCardInvoiceKey?: string | null };

/** Modelo de um lançamento que se repete todo mês */
export interface Recurrence {
  id: string;
  description: string;
  amountCents: number;
  type: TransactionType;
  category: string;
  accountId?: string;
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
  defaultCreditCardId?: string | null;
}

export const MAX_INSTALLMENTS = 48;
