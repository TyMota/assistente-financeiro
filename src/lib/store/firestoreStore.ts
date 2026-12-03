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
  type Firestore,
  type QuerySnapshot,
} from "firebase/firestore";
import { getFirebaseDb } from "../firebase";
import { shiftMonthKey } from "../format";
import { compact, toRecurrence, toSettings, toTransaction } from "./sanitize";
import { CATEGORIES, type AccountTypeOption, type AccountTransfer, type CategoryOption, type CreditCard, type FinancialAccount, type Transaction, type InvestmentAsset, type InvestmentOperation, type InvestmentDividend } from "../types";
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
const creditCardCol = (uid: string) => collection(db(), "users", uid, "creditCards");
const creditCardDoc = (uid: string, id: string) => doc(db(), "users", uid, "creditCards", id);
const investmentCollection = (uid: string, name: string) => collection(db(), "users", uid, name);
const investmentDocument = (uid: string, name: string, id: string) => doc(db(), "users", uid, name, id);

const mapTx = (snap: QuerySnapshot) =>
  snap.docs.map((d) => toTransaction(d.id, d.data()));

function cardLimitImpact(tx: Transaction | null): { cardId: string; delta: number } | null {
  if (!tx?.creditCardId) return null;
  return { cardId: tx.creditCardId, delta: tx.creditCardPayment ? -tx.amountCents : tx.amountCents };
}

function invoiceKeyFor(cardId: string, closingDay: number, tx: Transaction): string {
  if (tx.creditCardInvoiceKey) return tx.creditCardInvoiceKey;
  const month = tx.date.slice(0, 7);
  const period = Number(tx.date.slice(8, 10)) > closingDay ? shiftMonthKey(month, 1) : month;
  return `${cardId}:${period}`;
}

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
    if (ops.length > 450) throw new Error("Divida a alteração em grupos menores para manter a transação segura.");
    await runTransaction(db(), async (transaction) => {
      const ids = [...new Set(ops.map((op) => op.kind === "set" ? op.tx.id : op.id))];
      const snapshots = await Promise.all(ids.map((id) => transaction.get(txDoc(uid, id))));
      const currentById = new Map(snapshots.map((snap) => [snap.id, snap.exists() ? toTransaction(snap.id, snap.data()) : null]));
      const impacts = new Map<string, number>();
      const invoiceEvents = new Map<string, Array<{ tx: Transaction; sign: number }>>();
      for (const op of ops) {
        const id = op.kind === "set" ? op.tx.id : op.id;
        const previous = currentById.get(id) ?? null;
        let next: Transaction | null = null;
        if (op.kind === "set") next = op.tx;
        else if (op.kind === "update" && previous) next = {
          ...previous,
          ...compact(op.fields),
          accountId: op.fields.accountId === null ? undefined : op.fields.accountId ?? previous.accountId,
          creditCardId: op.fields.creditCardId === null ? undefined : op.fields.creditCardId ?? previous.creditCardId,
          creditCardInvoiceKey: op.fields.creditCardInvoiceKey === null ? undefined : op.fields.creditCardInvoiceKey ?? previous.creditCardInvoiceKey,
        };
        const oldImpact = cardLimitImpact(previous);
        const newImpact = cardLimitImpact(next);
        if (oldImpact) impacts.set(oldImpact.cardId, (impacts.get(oldImpact.cardId) ?? 0) - oldImpact.delta);
        if (newImpact) impacts.set(newImpact.cardId, (impacts.get(newImpact.cardId) ?? 0) + newImpact.delta);
        if (previous?.creditCardId) invoiceEvents.set(previous.creditCardId, [...(invoiceEvents.get(previous.creditCardId) ?? []), { tx: previous, sign: -1 }]);
        if (next?.creditCardId) invoiceEvents.set(next.creditCardId, [...(invoiceEvents.get(next.creditCardId) ?? []), { tx: next, sign: 1 }]);
        currentById.set(id, next);
      }
      const cardIds = [...new Set([...impacts.keys(), ...invoiceEvents.keys()])];
      if (ids.length + cardIds.length > 500) throw new Error("Esta alteração é grande demais para uma gravação atômica.");
      const cardSnapshots = await Promise.all(cardIds.map((cardId) => transaction.get(creditCardDoc(uid, cardId))));
      if (ops.length + cardIds.length > 500) throw new Error("Esta alteração é grande demais para uma gravação atômica.");
      const cardData = new Map(cardSnapshots.map((snap) => [snap.id, snap.exists() ? snap.data() : null]));
      for (const cardId of cardIds) {
        const current = cardData.get(cardId);
        if (!current) throw new Error("Um cartão vinculado à movimentação não existe mais.");
        const used = typeof current.limitUsedCents === "number" ? current.limitUsedCents : 0;
        const nextUsed = used + (impacts.get(cardId) ?? 0);
        if (nextUsed < 0) throw new Error("O pagamento excede o limite comprometido no cartão.");
        if (nextUsed > Number(current.limitCents)) throw new Error("O valor excede o limite disponível do cartão.");
        const invoiceTotals = { ...((current.invoiceTotalsCents ?? {}) as Record<string, number>) };
        const invoicePaid = { ...((current.invoicePaidCents ?? {}) as Record<string, number>) };
        const touchedInvoices = new Set<string>();
        for (const event of invoiceEvents.get(cardId) ?? []) {
          const key = invoiceKeyFor(cardId, Number(current.closingDay), event.tx);
          touchedInvoices.add(key);
          if (event.tx.creditCardPayment) invoicePaid[key] = (invoicePaid[key] ?? 0) + event.sign * event.tx.amountCents;
          else invoiceTotals[key] = (invoiceTotals[key] ?? 0) + event.sign * event.tx.amountCents;
        }
        for (const key of touchedInvoices) {
          const total = invoiceTotals[key] ?? 0;
          const paid = invoicePaid[key] ?? 0;
          if (total < 0 || paid < 0) throw new Error("O histórico da fatura está inconsistente.");
          if (paid > total) throw new Error("O pagamento excede o valor restante da fatura.");
        }
        transaction.update(creditCardDoc(uid, cardId), { limitUsedCents: nextUsed, invoiceTotalsCents: invoiceTotals, invoicePaidCents: invoicePaid, updatedAt: serverTimestamp() });
      }
      for (const op of ops) {
        const id = op.kind === "set" ? op.tx.id : op.id;
        if (op.kind === "delete") transaction.delete(txDoc(uid, id));
        else if (op.kind === "update") transaction.update(txDoc(uid, id), { ...compact(op.fields), updatedAt: serverTimestamp() });
        else {
          const data = { ...op.tx } as Record<string, unknown>;
          delete data.id;
          transaction.set(txDoc(uid, id), { ...compact(data), createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
        }
      }
    });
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
  listCreditCards: async (uid) => {
    const snap = await getDocs(creditCardCol(uid));
    return snap.docs.map((item) => ({ id: item.id, ...item.data() } as CreditCard));
  },
  saveCreditCard: (uid, card) => writeOptional(() => runTransaction(db(), async (transaction) => {
    const settingsRef = settingsDoc(uid);
    const accountRef = accountDoc(uid, card.paymentAccountId);
    const cardRef = creditCardDoc(uid, card.id);
    const [settingsSnap, accountSnap, existingCardSnap] = await Promise.all([transaction.get(settingsRef), transaction.get(accountRef), transaction.get(cardRef)]);
    if (!accountSnap.exists()) throw new Error("A conta de pagamento não existe mais.");
    const previousId = settingsSnap.data()?.defaultCreditCardId;
    if (card.isDefault && typeof previousId === "string" && previousId !== card.id) {
      const previousRef = creditCardDoc(uid, previousId);
      const previousSnap = await transaction.get(previousRef);
      if (previousSnap.exists()) transaction.update(previousRef, { isDefault: false });
    }
    const existingData = existingCardSnap.data();
    transaction.set(cardRef, {
      ...card,
      ...(typeof existingData?.limitUsedCents === "number" ? { limitUsedCents: existingData.limitUsedCents } : {}),
      ...(existingData?.invoiceTotalsCents ? { invoiceTotalsCents: existingData.invoiceTotalsCents } : {}),
      ...(existingData?.invoicePaidCents ? { invoicePaidCents: existingData.invoicePaidCents } : {}),
    });
    const nextDefault = card.isDefault ? card.id : previousId === card.id ? null : previousId ?? null;
    transaction.set(settingsRef, { ...(settingsSnap.data() ?? { budgets: {} }), defaultCreditCardId: nextDefault, updatedAt: serverTimestamp() });
  })),
  deleteCreditCard: (uid, id) => writeOptional(() => runTransaction(db(), async (transaction) => {
    const settingsRef = settingsDoc(uid);
    const settingsSnap = await transaction.get(settingsRef);
    transaction.delete(creditCardDoc(uid, id));
    if (settingsSnap.data()?.defaultCreditCardId === id) transaction.set(settingsRef, { ...(settingsSnap.data() ?? { budgets: {} }), defaultCreditCardId: null, updatedAt: serverTimestamp() });
  })),
  listInvestmentAssets: async (uid) => (await getDocs(investmentCollection(uid, "investmentAssets"))).docs.map((item) => ({ id: item.id, ...item.data() } as InvestmentAsset)),
  saveInvestmentAsset: (uid, item) => writeOptional(() => setDoc(investmentDocument(uid, "investmentAssets", item.id), item)),
  deleteInvestmentAsset: (uid, id) => writeOptional(() => deleteDoc(investmentDocument(uid, "investmentAssets", id))),
  listInvestmentOperations: async (uid) => (await getDocs(investmentCollection(uid, "investmentOperations"))).docs.map((item) => ({ id: item.id, ...item.data() } as InvestmentOperation)),
  saveInvestmentOperation: (uid, item) => writeOptional(() => setDoc(investmentDocument(uid, "investmentOperations", item.id), item)),
  deleteInvestmentOperation: (uid, id) => writeOptional(() => deleteDoc(investmentDocument(uid, "investmentOperations", id))),
  listInvestmentDividends: async (uid) => (await getDocs(investmentCollection(uid, "investmentDividends"))).docs.map((item) => ({ id: item.id, ...item.data() } as InvestmentDividend)),
  saveInvestmentDividend: (uid, item) => writeOptional(() => setDoc(investmentDocument(uid, "investmentDividends", item.id), item)),
  deleteInvestmentDividend: (uid, id) => writeOptional(() => deleteDoc(investmentDocument(uid, "investmentDividends", id))),
  saveInvestmentBundle: (uid, operation, assets, cashTx) => writeOptional(() => runTransaction(db(), async (transaction) => {
    const account = await transaction.get(accountDoc(uid, operation.accountId));
    if (!account.exists()) throw new Error("A conta selecionada não existe mais.");
    transaction.set(investmentDocument(uid, "investmentOperations", operation.id), operation);
    for (const asset of Array.isArray(assets) ? assets : [assets]) transaction.set(investmentDocument(uid, "investmentAssets", asset.id), asset);
    transaction.set(txDoc(uid, cashTx.id), cashTx);
  })),
  deleteInvestmentBundle: (uid, operationId, cashTransactionId, asset) => writeOptional(() => runTransaction(db(), async (transaction) => {
    transaction.delete(investmentDocument(uid, "investmentOperations", operationId));
    transaction.delete(txDoc(uid, cashTransactionId));
    transaction.set(investmentDocument(uid, "investmentAssets", asset.id), asset);
  })),
  saveInvestmentDividendBundle: (uid, dividend, cashTx) => writeOptional(() => runTransaction(db(), async (transaction) => {
    const account = await transaction.get(accountDoc(uid, dividend.accountId));
    if (!account.exists()) throw new Error("A conta selecionada não existe mais.");
    transaction.set(investmentDocument(uid, "investmentDividends", dividend.id), dividend);
    transaction.set(txDoc(uid, cashTx.id), cashTx);
  })),
};
