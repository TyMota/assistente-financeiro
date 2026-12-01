import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type Firestore,
  type QuerySnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";
import { compact, toRecurrence, toSettings, toTransaction } from "./sanitize";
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
};
