import { compact, toRecurrence, toSettings, toTransaction } from "./sanitize";
import type { Recurrence, Transaction, UserSettings } from "../types";
import type { DataStore } from "./types";

const STORAGE_KEY = "papi-local-data-v1";

interface LocalData {
  transactions: Record<string, Transaction>;
  recurrences: Record<string, Recurrence>;
  settings: UserSettings;
}

function read(): LocalData {
  const empty: LocalData = {
    transactions: {},
    recurrences: {},
    settings: toSettings(null),
  };
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as {
      transactions?: Record<string, Record<string, unknown>>;
      recurrences?: Record<string, Record<string, unknown>>;
      settings?: Record<string, unknown>;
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
        data.transactions[op.id] = { ...current, ...compact(op.fields) };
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
};

export function clearLocalData(): void {
  window.localStorage.removeItem(STORAGE_KEY);
}
