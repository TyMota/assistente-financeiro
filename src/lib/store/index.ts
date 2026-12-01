import { isFirebaseConfigured } from "../firebase";
import { firestoreStore } from "./firestoreStore";
import { localStore } from "./localStore";
import type { DataStore } from "./types";

/** Sem credenciais do Firebase o app funciona salvando neste navegador. */
export function getStore(): DataStore {
  return isFirebaseConfigured ? firestoreStore : localStore;
}

export type { DataStore, WriteOp } from "./types";
