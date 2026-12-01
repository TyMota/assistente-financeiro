import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Firestore,
  type QuerySnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";
import { compact, toRecurrence, toSettings, toTransaction } from "./sanitize";
import { CATEGORIES, type AccountTypeOption, type AccountTransfer, type CategoryOption, type FinancialAccount } from "../types";
import type { DataStore } from "./types";

function db(): Firestore {
  const instance = getFirebaseDb();
  if (!instance) throw new Error("Firebase não configurado.");
  return instance;
}

const txCol = (uid: string) => collection(db(), "users", uid, "transactions");
const txDoc = (uid: string, id: string) =>
  doc(db(), "users", uid, "transactions", id);
const recCol = (uid: string) => collection(db(), "users", uid, "recurrences");
const recDoc = (uid: string, id: string) =>
  doc(db(), "users", uid, "recurrences", id);
const settingsDoc = (uid: string) => doc(db(), "users", uid, "settings", "main");
const categoryCol = (uid: string) => collection(db(), "users", uid, "categories");
const categoryDoc = (uid: string, id: string) => doc(db(), "users", uid, "categories", id);
const accountCol = (uid: string) => collection(db(), "users", uid, "accounts");
const accountDoc = (uid: string, id: string) => doc(db(), "users", uid, "accounts", id);
const accountTypesCol = (uid: string) => collection(db(), "users", uid, "accountTypes");
const accountTypeDoc = (uid: string, id: string) => doc(db(), "users", uid, "accountTypes", id);
const transferCol = (uid: string) => collection(db(), "users", uid, "accountTransfers");
const transferDoc = (uid: string, id: string) => doc(db(), "users", uid, "accountTransfers", id);

const mapTx = (snap: QuerySnapshot) =>
  snap.docs.map((d) => toTransaction(d.id, d.data()));

function isPermissionDenied(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "permission-denied"
  );
}

/**
 * Recorrências e orçamentos usam coleções novas. Se as firestore.rules antigas
 * ainda estiverem publicadas, a leitura é negada: seguimos sem esses recursos
 * em vez de derrubar o app inteiro.
 */
async function readOptional<T>(read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await read();
  } catch (error) {
    if (!isPermissionDenied(error)) throw error;
    console.warn(
      "[papi] Sem permissão nas coleções novas. Publique o firestore.rules atualizado.",
    );
    return fallback;
  }
}

async function writeOptional(write: () => Promise<void>): Promise<void> {
  try {
    await write();
  } catch (error) {
    if (!isPermissionDenied(error)) throw error;
    throw new Error(
      "O Firebase negou a gravação. Publique o firestore.rules atualizado.",
    );
  }
}

export const firestoreStore: DataStore = {
  newId: (uid) => doc(txCol(uid)).id,

  async listByRange(uid, start, end) {
    return mapTx(
      await getDocs(
        query(
          txCol(uid),
          where("date", ">=", start),
          where("date", "<=", end),
          orderBy("date", "desc"),
        ),
      ),
    );
  },

  async listByField(uid, field, value) {
    return mapTx(await getDocs(query(txCol(uid), where(field, "==", value))));
  },

  async listAll(uid) {
    return mapTx(await getDocs(query(txCol(uid), orderBy("date", "desc"))));
  },

  async get(uid, id) {
    const snap = await getDoc(txDoc(uid, id));
    return snap.exists() ? toTransaction(snap.id, snap.data()) : null;
  },

  async commit(uid, ops) {
    if (ops.length === 0) return;
    const batch = writeBatch(db());
    for (const op of ops) {
      if (op.kind === "delete") {
        batch.delete(txDoc(uid, op.id));
      } else if (op.kind === "update") {
        batch.update(txDoc(uid, op.id), {
          ...compact(op.fields),
          updatedAt: serverTimestamp(),
        });
      } else {
        const { id, ...data } = op.tx;
        batch.set(txDoc(uid, id), {
          ...compact(data),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  },

  listRecurrences: (uid) =>
    readOptional(async () => {
      const snap = await getDocs(recCol(uid));
      return snap.docs.map((d) => toRecurrence(d.id, d.data()));
    }, []),

  saveRecurrence: (uid, { id, ...data }) =>
    writeOptional(() =>
      setDoc(recDoc(uid, id), { ...data, updatedAt: serverTimestamp() }),
    ),

  deleteRecurrence: (uid, id) =>
    writeOptional(() => deleteDoc(recDoc(uid, id))),

  getSettings: (uid) =>
    readOptional(
      async () => toSettings((await getDoc(settingsDoc(uid))).data()),
      toSettings(null),
    ),

  saveSettings: (uid, settings) =>
    writeOptional(() =>
      setDoc(settingsDoc(uid), { ...settings, updatedAt: serverTimestamp() }),
    ),

  async listCategories(uid) {
    return readOptional(async () => {
      const snap = await getDocs(categoryCol(uid));
      const overrides = new Map(snap.docs.map((d) => [d.id, d.data() as Omit<CategoryOption, "id">]));
      return [...CATEGORIES.map((c) => ({ ...c, ...overrides.get(c.id) })),
        ...snap.docs.filter((d) => !CATEGORIES.some((c) => c.id === d.id)).map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryOption, "id">) }))];
    }, [...CATEGORIES]);
  },

  saveCategory: (uid, { id, ...category }) => writeOptional(() =>
    setDoc(categoryDoc(uid, id), category),
  ),

  deleteCategory: (uid, id) => writeOptional(() => deleteDoc(categoryDoc(uid, id))),

  listAccounts: (uid) => readOptional(async () => {
    const snap = await getDocs(accountCol(uid));
    return snap.docs.map((item) => ({ id: item.id, ...item.data() } as FinancialAccount));
  }, []),

  saveAccount: (uid, account) => writeOptional(async () => {
    await runTransaction(db(), async (transaction) => {
      const preferences = await transaction.get(settingsDoc(uid));
      const settings = preferences.data() ?? {};
      const previousDefault = typeof settings.defaultAccountId === "string" ? settings.defaultAccountId : null;
      if (account.isDefault && previousDefault && previousDefault !== account.id) {
        const previousRef = accountDoc(uid, previousDefault);
        const previous = await transaction.get(previousRef);
        if (previous.exists()) transaction.update(previousRef, { isDefault: false });
      }
      transaction.set(accountDoc(uid, account.id), account);
      const nextDefault = account.isDefault ? account.id : previousDefault === account.id ? null : previousDefault;
      if (nextDefault !== previousDefault) transaction.set(settingsDoc(uid), { ...settings, defaultAccountId: nextDefault, updatedAt: serverTimestamp() });
    });
  }),

  deleteAccount: (uid, id) => writeOptional(async () => {
    await runTransaction(db(), async (transaction) => {
      const preferences = await transaction.get(settingsDoc(uid));
      const settings = preferences.data() ?? { budgets: {} };
      transaction.delete(accountDoc(uid, id));
      if (settings.defaultAccountId === id) transaction.set(settingsDoc(uid), { ...settings, defaultAccountId: null, updatedAt: serverTimestamp() });
    });
  }),

  listAccountTypes: (uid) => readOptional(async () => {
    const snap = await getDocs(accountTypesCol(uid));
    return snap.docs.map((item) => ({ id: item.id, ...item.data() } as AccountTypeOption));
  }, []),
  saveAccountType: (uid, { id, ...data }) => writeOptional(() => setDoc(accountTypeDoc(uid, id), data)),
  deleteAccountType: (uid, id) => writeOptional(() => deleteDoc(accountTypeDoc(uid, id))),
  listAccountTransfers: (uid) => readOptional(async () => {
    const snap = await getDocs(transferCol(uid));
    return snap.docs.map((item) => ({ id: item.id, ...item.data() } as AccountTransfer));
  }, []),
  saveAccountTransfer: (uid, transfer) => writeOptional(() => setDoc(transferDoc(uid, transfer.id), transfer)),
  saveAccountTransferAtomically: (uid, transfer) => writeOptional(() => runTransaction(db(), async (transaction) => {
    const fromRef = accountDoc(uid, transfer.fromAccountId);
    const toRef = accountDoc(uid, transfer.toAccountId);
    const transferRef = transferDoc(uid, transfer.id);
    const [from, to] = await Promise.all([transaction.get(fromRef), transaction.get(toRef)]);
    if (!from.exists() || !to.exists()) throw new Error("Uma das contas não existe mais.");
    transaction.set(transferRef, transfer);
  })),
  deleteAccountTransfer: (uid, id) => writeOptional(() => deleteDoc(transferDoc(uid, id))),
};
