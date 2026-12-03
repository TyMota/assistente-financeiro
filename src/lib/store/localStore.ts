import { compact, toRecurrence, toSettings, toTransaction } from "./sanitize";
import { CATEGORIES, type AccountTypeOption, type AccountTransfer, type CategoryOption, type CreditCard, type FinancialAccount, type Recurrence, type Transaction, type UserSettings, type InvestmentAsset, type InvestmentOperation, type InvestmentDividend } from "../types";
import type { DataStore } from "./types";

const STORAGE_KEY = "papi-local-data-v1";

interface LocalData {
  transactions: Record<string, Transaction>;
  recurrences: Record<string, Recurrence>;
  settings: UserSettings;
  categories: Record<string, CategoryOption>;
  accounts: Record<string, FinancialAccount>;
  accountTypes: Record<string, AccountTypeOption>;
  accountTransfers: Record<string, AccountTransfer>;
  creditCards: Record<string, CreditCard>;
  investmentAssets: Record<string, InvestmentAsset>;
  investmentOperations: Record<string, InvestmentOperation>;
  investmentDividends: Record<string, InvestmentDividend>;
}

function read(): LocalData {
  const empty: LocalData = {
    transactions: {},
    recurrences: {},
    settings: toSettings(null),
    categories: {},
    accounts: {},
    accountTypes: {},
    accountTransfers: {},
    creditCards: {},
    investmentAssets: {}, investmentOperations: {}, investmentDividends: {},
  };
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as {
      transactions?: Record<string, Record<string, unknown>>;
      recurrences?: Record<string, Record<string, unknown>>;
      settings?: Record<string, unknown>;
      categories?: Record<string, CategoryOption>;
      accounts?: Record<string, FinancialAccount>;
      accountTypes?: Record<string, AccountTypeOption>;
      accountTransfers?: Record<string, AccountTransfer>;
      creditCards?: Record<string, CreditCard>;
      investmentAssets?: Record<string, InvestmentAsset>;
      investmentOperations?: Record<string, InvestmentOperation>;
      investmentDividends?: Record<string, InvestmentDividend>;
    };
    return {
      transactions: Object.fromEntries(
        Object.entries(parsed.transactions ?? {}).map(([id, d]) => [
          id,
          toTransaction(id, d),
        ]),
      ),
      recurrences: Object.fromEntries(
        Object.entries(parsed.recurrences ?? {}).map(([id, d]) => [
          id,
          toRecurrence(id, d),
        ]),
      ),
      settings: toSettings(parsed.settings),
      categories: parsed.categories ?? {},
      accounts: parsed.accounts ?? {},
      accountTypes: parsed.accountTypes ?? {},
      accountTransfers: parsed.accountTransfers ?? {},
      creditCards: parsed.creditCards ?? {},
      investmentAssets: parsed.investmentAssets ?? {}, investmentOperations: parsed.investmentOperations ?? {}, investmentDividends: parsed.investmentDividends ?? {},
    };
  } catch {
    // Nunca sobrescreve em silêncio: preserva o conteúdo ilegível para resgate
    window.localStorage.setItem(`${STORAGE_KEY}-corrompido`, raw);
    return empty;
  }
}

function write(data: LocalData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    throw new Error(
      "O navegador recusou salvar (armazenamento cheio ou bloqueado).",
    );
  }
}

const byDateDesc = (a: Transaction, b: Transaction) =>
  b.date.localeCompare(a.date) || b.id.localeCompare(a.id);

function listWhere(match: (tx: Transaction) => boolean): Transaction[] {
  return Object.values(read().transactions).filter(match).sort(byDateDesc);
}

let counter = 0;

export const localStore: DataStore = {
  // Prefixo de tempo: ids mais novos ordenam depois dentro do mesmo dia
  newId: () =>
    `${Date.now().toString(36)}${(counter++ % 1296).toString(36).padStart(2, "0")}${Math.random().toString(36).slice(2, 8)}`,

  listByRange: async (_uid, start, end) =>
    listWhere((tx) => tx.date >= start && tx.date <= end),

  listByField: async (_uid, field, value) =>
    listWhere((tx) => tx[field] === value),

  listAll: async () => listWhere(() => true),

  get: async (_uid, id) => read().transactions[id] ?? null,

  async commit(_uid, ops) {
    const data = read();
    for (const op of ops) {
      if (op.kind === "delete") {
        delete data.transactions[op.id];
      } else if (op.kind === "update") {
        const current = data.transactions[op.id];
        if (!current) throw new Error("Lançamento não encontrado.");
        const next: Transaction = {
          ...current,
          ...compact(op.fields),
          accountId: op.fields.accountId === null ? undefined : op.fields.accountId ?? current.accountId,
          creditCardId: op.fields.creditCardId === null ? undefined : op.fields.creditCardId ?? current.creditCardId,
          creditCardInvoiceKey: op.fields.creditCardInvoiceKey === null ? undefined : op.fields.creditCardInvoiceKey ?? current.creditCardInvoiceKey,
        };
        data.transactions[op.id] = next;
      } else {
        data.transactions[op.tx.id] = op.tx;
      }
    }
    write(data);
  },

  listRecurrences: async () => Object.values(read().recurrences),

  async saveRecurrence(_uid, recurrence) {
    const data = read();
    data.recurrences[recurrence.id] = recurrence;
    write(data);
  },

  async deleteRecurrence(_uid, id) {
    const data = read();
    delete data.recurrences[id];
    write(data);
  },

  getSettings: async () => read().settings,

  async saveSettings(_uid, settings) {
    const data = read();
    data.settings = settings;
    write(data);
  },

  listCategories: async () => {
    const overrides = read().categories;
    return [...CATEGORIES.map((c) => ({ ...c, ...overrides[c.id] })), ...Object.values(overrides).filter((c) => !CATEGORIES.some((b) => b.id === c.id))];
  },
  async saveCategory(_uid, category) {
    const data = read(); data.categories[category.id] = category; write(data);
  },
  async deleteCategory(_uid, id) {
    const data = read(); delete data.categories[id]; write(data);
  },
  listAccounts: async () => Object.values(read().accounts),
  async saveAccount(_uid, account) {
    const data = read();
    if (account.isDefault) for (const saved of Object.values(data.accounts)) saved.isDefault = false;
    data.accounts[account.id] = account;
    write(data);
  },
  async deleteAccount(_uid, id) { const data = read(); delete data.accounts[id]; write(data); },
  listAccountTypes: async () => Object.values(read().accountTypes),
  async saveAccountType(_uid, type) { const data = read(); data.accountTypes[type.id] = type; write(data); },
  async deleteAccountType(_uid, id) { const data = read(); delete data.accountTypes[id]; write(data); },
  listAccountTransfers: async () => Object.values(read().accountTransfers),
  async saveAccountTransfer(_uid, transfer) { const data = read(); data.accountTransfers[transfer.id] = transfer; write(data); },
  async saveAccountTransferAtomically(_uid, transfer) { const data = read(); data.accountTransfers[transfer.id] = transfer; write(data); },
  async deleteAccountTransfer(_uid, id) { const data = read(); delete data.accountTransfers[id]; write(data); },
  listCreditCards: async () => Object.values(read().creditCards),
  async saveCreditCard(_uid, card) { const data = read(); if (card.isDefault) for (const item of Object.values(data.creditCards)) item.isDefault = false; data.creditCards[card.id] = card; write(data); },
  async deleteCreditCard(_uid, id) { const data = read(); delete data.creditCards[id]; if (data.settings.defaultCreditCardId === id) data.settings.defaultCreditCardId = null; write(data); },
  listInvestmentAssets: async () => Object.values(read().investmentAssets),
  async saveInvestmentAsset(_uid, asset) { const data = read(); data.investmentAssets[asset.id] = asset; write(data); },
  async deleteInvestmentAsset(_uid, id) { const data = read(); delete data.investmentAssets[id]; write(data); },
  listInvestmentOperations: async () => Object.values(read().investmentOperations),
  async saveInvestmentOperation(_uid, item) { const data = read(); data.investmentOperations[item.id] = item; write(data); },
  async deleteInvestmentOperation(_uid, id) { const data = read(); delete data.investmentOperations[id]; write(data); },
  listInvestmentDividends: async () => Object.values(read().investmentDividends),
  async saveInvestmentDividend(_uid, item) { const data = read(); data.investmentDividends[item.id] = item; write(data); },
  async deleteInvestmentDividend(_uid, id) { const data = read(); delete data.investmentDividends[id]; write(data); },
  async saveInvestmentBundle(_uid, operation, assets, cashTx) { const data = read(); data.investmentOperations[operation.id] = operation; for (const asset of Array.isArray(assets) ? assets : [assets]) data.investmentAssets[asset.id] = asset; data.transactions[cashTx.id] = cashTx; write(data); },
  async deleteInvestmentBundle(_uid, operationId, cashTransactionId, asset) { const data = read(); delete data.investmentOperations[operationId]; delete data.transactions[cashTransactionId]; data.investmentAssets[asset.id] = asset; write(data); },
  async saveInvestmentDividendBundle(_uid, dividend, cashTx) { const data = read(); data.investmentDividends[dividend.id] = dividend; data.transactions[cashTx.id] = cashTx; write(data); },
};

export function clearLocalData(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
