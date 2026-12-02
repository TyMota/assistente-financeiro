import type {
  Recurrence,
  CategoryOption,
  FinancialAccount,
  AccountTypeOption,
  AccountTransfer,
  CreditCard,
  Transaction,
  TransactionFields,
  UserSettings,
} from "../types";

export type WriteOp =
  | { kind: "set"; tx: Transaction }
  | { kind: "update"; id: string; fields: TransactionFields }
  | { kind: "delete"; id: string };

/**
 * Operações mínimas de persistência. As regras de negócio ficam em
 * transactions.ts / recurrences.ts e valem igual para Firebase e modo local.
 */
export interface DataStore {
  newId(uid: string): string;
  listByRange(uid: string, start: string, end: string): Promise<Transaction[]>;
  listByField(
    uid: string,
    field: "installmentGroupId" | "recurrenceId",
    value: string,
  ): Promise<Transaction[]>;
  listAll(uid: string): Promise<Transaction[]>;
  get(uid: string, id: string): Promise<Transaction | null>;
  /** Aplica tudo ou nada */
  commit(uid: string, ops: WriteOp[]): Promise<void>;

  listRecurrences(uid: string): Promise<Recurrence[]>;
  saveRecurrence(uid: string, recurrence: Recurrence): Promise<void>;
  deleteRecurrence(uid: string, id: string): Promise<void>;

  getSettings(uid: string): Promise<UserSettings>;
  saveSettings(uid: string, settings: UserSettings): Promise<void>;
  listCategories(uid: string): Promise<CategoryOption[]>;
  saveCategory(uid: string, category: CategoryOption): Promise<void>;
  deleteCategory(uid: string, id: string): Promise<void>;
  listAccounts(uid: string): Promise<FinancialAccount[]>;
  saveAccount(uid: string, account: FinancialAccount): Promise<void>;
  deleteAccount(uid: string, id: string): Promise<void>;
  listAccountTypes(uid: string): Promise<AccountTypeOption[]>;
  saveAccountType(uid: string, type: AccountTypeOption): Promise<void>;
  deleteAccountType(uid: string, id: string): Promise<void>;
  listAccountTransfers(uid: string): Promise<AccountTransfer[]>;
  saveAccountTransfer(uid: string, transfer: AccountTransfer): Promise<void>;
  saveAccountTransferAtomically(uid: string, transfer: AccountTransfer): Promise<void>;
  deleteAccountTransfer(uid: string, id: string): Promise<void>;
  listCreditCards(uid: string): Promise<CreditCard[]>;
  saveCreditCard(uid: string, card: CreditCard): Promise<void>;
  deleteCreditCard(uid: string, id: string): Promise<void>;
}
