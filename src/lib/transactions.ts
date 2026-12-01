import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from "firebase/firestore";
import { getFirebaseDb } from "./firebase";
import { getMonthRange, isValidDateString } from "./format";
import { addMonthsToDateString, splitInstallments } from "./naturalParser";
import { Transaction, TransactionInput } from "./types";

function getUserTransactionsCollection(uid: string) {
  const db = getFirebaseDb();
  if (!db) {
    throw new Error("Firebase não configurado.");
  }
  return collection(db, "users", uid, "transactions");
}

function mapDocToTransaction(id: string, data: DocumentData): Transaction {
  return {
    id,
    description: String(data.description ?? ""),
    amountCents: Number(data.amountCents ?? 0),
    type: data.type === "income" ? "income" : "expense",
    category: String(data.category ?? "other_expense"),
    date: String(data.date ?? ""),
    status: data.status === "paid" ? "paid" : "pending",
    ...(typeof data.installmentGroupId === "string"
      ? { installmentGroupId: data.installmentGroupId }
      : {}),
    ...(typeof data.installmentIndex === "number"
      ? { installmentIndex: data.installmentIndex }
      : {}),
    ...(typeof data.installmentTotal === "number"
      ? { installmentTotal: data.installmentTotal }
      : {}),
    ...(typeof data.totalPurchaseCents === "number"
      ? { totalPurchaseCents: data.totalPurchaseCents }
      : {}),
  };
}

function validateTransactionInput(input: TransactionInput): void {
  if (!input.description.trim()) {
    throw new Error("Informe uma descrição para o lançamento.");
  }
  if (!Number.isInteger(input.amountCents) || input.amountCents <= 0) {
    throw new Error("Informe um valor maior que zero.");
  }
  if (!isValidDateString(input.date)) {
    throw new Error("Informe uma data válida.");
  }
  if (!input.category) {
    throw new Error("Selecione uma categoria.");
  }
}

export async function listTransactionsByMonth(
  uid: string,
  monthKey: string,
): Promise<Transaction[]> {
  const { start, end } = getMonthRange(monthKey);
  const ref = getUserTransactionsCollection(uid);
  const q = query(
    ref,
    where("date", ">=", start),
    where("date", "<=", end),
    orderBy("date", "desc"),
  );

  const snapshot = await getDocs(q);
  return snapshot.docs.map((item) => mapDocToTransaction(item.id, item.data()));
}

export async function getTransactionById(
  uid: string,
  id: string,
): Promise<Transaction | null> {
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");

  const docRef = doc(db, "users", uid, "transactions", id);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return null;

  return mapDocToTransaction(snap.id, snap.data());
}

export async function createTransaction(
  uid: string,
  input: TransactionInput,
): Promise<string> {
  validateTransactionInput(input);
  const ref = getUserTransactionsCollection(uid);
  const created = await addDoc(ref, {
    description: input.description.trim(),
    amountCents: input.amountCents,
    type: input.type,
    category: input.category,
    date: input.date,
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return created.id;
}

export interface InstallmentCreationResult {
  groupId: string;
  firstId: string;
  installmentAmounts: number[];
}

export async function createInstallmentTransactions(
  uid: string,
  params: {
    description: string;
    totalCents: number;
    category: string;
    baseDate: string;
    count: number;
    startsNextMonth?: boolean;
    firstStatus?: "paid" | "pending";
    replaceSingleId?: string;
    replaceGroupId?: string;
  },
): Promise<InstallmentCreationResult> {
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");

  const ref = getUserTransactionsCollection(uid);
  const batch = writeBatch(db);

  if (params.replaceSingleId) {
    batch.delete(doc(db, "users", uid, "transactions", params.replaceSingleId));
  }

  if (params.replaceGroupId) {
    const existingSnap = await getDocs(
      query(ref, where("installmentGroupId", "==", params.replaceGroupId)),
    );
    existingSnap.docs.forEach((d) => batch.delete(d.ref));
  }

  const groupId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `grp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const amounts = splitInstallments(params.totalCents, params.count);
  const startOffset = params.startsNextMonth ? 1 : 0;
  let firstId = "";

  for (let i = 0; i < params.count; i++) {
    const newRef = doc(ref);
    if (i === 0) firstId = newRef.id;

    const installmentDate = addMonthsToDateString(
      params.baseDate,
      startOffset + i,
    );
    const isFuture = startOffset + i > 0;
    const status = isFuture ? "pending" : (params.firstStatus ?? "paid");

    batch.set(newRef, {
      description: `${params.description.trim()} (${i + 1}/${params.count})`,
      amountCents: amounts[i],
      type: "expense",
      category: params.category,
      date: installmentDate,
      status,
      installmentGroupId: groupId,
      installmentIndex: i + 1,
      installmentTotal: params.count,
      totalPurchaseCents: params.totalCents,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return { groupId, firstId, installmentAmounts: amounts };
}

export async function updateTransaction(
  uid: string,
  id: string,
  input: TransactionInput,
): Promise<void> {
  validateTransactionInput(input);
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");

  const docRef = doc(db, "users", uid, "transactions", id);
  await updateDoc(docRef, {
    description: input.description.trim(),
    amountCents: input.amountCents,
    type: input.type,
    category: input.category,
    date: input.date,
    status: input.status,
    updatedAt: serverTimestamp(),
  });
}

export async function updateTransactionFields(
  uid: string,
  id: string,
  fields: Partial<Pick<TransactionInput, "amountCents" | "category" | "status" | "date" | "description">>,
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");
  const docRef = doc(db, "users", uid, "transactions", id);
  await updateDoc(docRef, {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export async function updateInstallmentGroupCategory(
  uid: string,
  groupId: string,
  category: string,
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");
  const ref = getUserTransactionsCollection(uid);
  const snap = await getDocs(
    query(ref, where("installmentGroupId", "==", groupId)),
  );
  const batch = writeBatch(db);
  snap.docs.forEach((d) => {
    batch.update(d.ref, { category, updatedAt: serverTimestamp() });
  });
  await batch.commit();
}

export async function toggleTransactionStatus(
  uid: string,
  id: string,
  nextStatus: "paid" | "pending",
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");

  const docRef = doc(db, "users", uid, "transactions", id);
  await updateDoc(docRef, {
    status: nextStatus,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteTransaction(uid: string, id: string): Promise<void> {
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");

  const docRef = doc(db, "users", uid, "transactions", id);
  await deleteDoc(docRef);
}

export async function deleteInstallmentGroup(
  uid: string,
  groupId: string,
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) throw new Error("Firebase não configurado.");
  const ref = getUserTransactionsCollection(uid);
  const snap = await getDocs(
    query(ref, where("installmentGroupId", "==", groupId)),
  );
  const batch = writeBatch(db);
  snap.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
}
