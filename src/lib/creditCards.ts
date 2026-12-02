import { getStore } from "./store";
import { daysInMonth, getTodayDateString, isValidDateString, shiftMonthKey } from "./format";
import { calculateAccountBalance } from "./finance";
import { listAccountTransfers } from "./financialAccounts";
import type { CreditCard, CreditCardBrand, Transaction } from "./types";

export const CREDIT_CARD_PAYMENT_CATEGORY = "credit_card_payment";
export const CREDIT_CARD_BRANDS: CreditCardBrand[] = ["Visa", "Mastercard", "Elo", "American Express", "Hipercard", "Outra"];
export interface CreditCardInvoice {
  key: string;
  cardId: string;
  periodMonth: string;
  closingDate: string;
  dueDate: string;
  status: "open" | "closed" | "overdue" | "paid";
  totalCents: number;
  paidCents: number;
  remainingCents: number;
  purchases: Transaction[];
  payments: Transaction[];
}

function dateAtDay(month: string, day: number): string {
  return `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, "0")}`;
}

export function getInvoiceKey(card: Pick<CreditCard, "id" | "closingDay">, date: string): string {
  const month = date.slice(0, 7);
  const periodMonth = Number(date.slice(8, 10)) > card.closingDay ? shiftMonthKey(month, 1) : month;
  return `${card.id}:${periodMonth}`;
}

export function calculateCreditCardInvoices(card: CreditCard, transactions: readonly Transaction[], today = getTodayDateString()): CreditCardInvoice[] {
  const purchases = transactions.filter((tx) => tx.creditCardId === card.id && !tx.creditCardPayment);
  const payments = transactions.filter((tx) => tx.creditCardId === card.id && tx.creditCardPayment);
  const purchaseGroups = new Map<string, Transaction[]>();
  for (const purchase of purchases) {
    const key = purchase.creditCardInvoiceKey ?? getInvoiceKey(card, purchase.date);
    purchaseGroups.set(key, [...(purchaseGroups.get(key) ?? []), purchase]);
  }
  for (const payment of payments) if (payment.creditCardInvoiceKey && !purchaseGroups.has(payment.creditCardInvoiceKey)) purchaseGroups.set(payment.creditCardInvoiceKey, []);
  const todayMonth = today.slice(0, 7);
  const currentPeriodMonth = Number(today.slice(8, 10)) > card.closingDay ? shiftMonthKey(todayMonth, 1) : todayMonth;
  const currentKey = `${card.id}:${currentPeriodMonth}`;
  if (!purchaseGroups.has(currentKey)) purchaseGroups.set(currentKey, []);
  return [...purchaseGroups].map(([key, items]) => {
    const periodMonth = key.slice(card.id.length + 1);
    const closingDate = dateAtDay(periodMonth, card.closingDay);
    const dueMonth = shiftMonthKey(periodMonth, 1);
    const dueDate = dateAtDay(dueMonth, card.dueDay);
    const totalCents = items.reduce((sum, item) => sum + item.amountCents, 0);
    const paidCents = payments.filter((payment) => payment.creditCardInvoiceKey === key).reduce((sum, payment) => sum + payment.amountCents, 0);
    const remainingCents = Math.max(0, totalCents - paidCents);
    const status: CreditCardInvoice["status"] = totalCents > 0 && remainingCents === 0 ? "paid" : today > dueDate && remainingCents > 0 ? "overdue" : today > closingDate ? "closed" : "open";
    return { key, cardId: card.id, periodMonth, closingDate, dueDate, status, totalCents, paidCents, remainingCents, purchases: items.sort((a, b) => a.date.localeCompare(b.date)), payments: payments.filter((payment) => payment.creditCardInvoiceKey === key).sort((a, b) => a.date.localeCompare(b.date)) };
  }).sort((a, b) => b.periodMonth.localeCompare(a.periodMonth));
}

export function assertCreditCardPurchaseChangesCovered(cards: readonly CreditCard[], transactions: readonly Transaction[], removed: readonly Transaction[], added: readonly Transaction[] = []): void {
  const invoices = new Map(cards.flatMap((card) => calculateCreditCardInvoices(card, transactions).map((invoice) => [invoice.key, invoice] as const)));
  const deltas = new Map<string, number>();
  for (const tx of removed) if (tx.creditCardId && !tx.creditCardPayment) {
    const card = cards.find((item) => item.id === tx.creditCardId);
    if (card) { const key = tx.creditCardInvoiceKey ?? getInvoiceKey(card, tx.date); deltas.set(key, (deltas.get(key) ?? 0) - tx.amountCents); }
  }
  for (const tx of added) if (tx.creditCardId && !tx.creditCardPayment) {
    const card = cards.find((item) => item.id === tx.creditCardId);
    if (card) { const key = tx.creditCardInvoiceKey ?? getInvoiceKey(card, tx.date); deltas.set(key, (deltas.get(key) ?? 0) + tx.amountCents); }
  }
  for (const [key, delta] of deltas) {
    const invoice = invoices.get(key);
    if (invoice && invoice.totalCents + delta < invoice.paidCents) throw new Error("Esta fatura já recebeu pagamentos que cobrem esta compra. Estorne primeiro o pagamento para cancelar ou reduzir a compra.");
  }
}

export async function listCreditCards(uid: string): Promise<CreditCard[]> {
  return (await getStore().listCreditCards(uid)).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name, "pt-BR"));
}

export async function saveCreditCard(uid: string, input: Omit<CreditCard, "id">, id?: string): Promise<void> {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 50) throw new Error("O nome do cartão deve ter entre 2 e 50 caracteres.");
  if (!CREDIT_CARD_BRANDS.includes(input.brand)) throw new Error("Escolha uma bandeira válida.");
  if (!Number.isSafeInteger(input.limitCents) || input.limitCents <= 0) throw new Error("O limite precisa ser maior que zero.");
  if (!Number.isInteger(input.closingDay) || input.closingDay < 1 || input.closingDay > 31 || !Number.isInteger(input.dueDay) || input.dueDay < 1 || input.dueDay > 31) throw new Error("Informe dias de fechamento e vencimento entre 1 e 31.");
  const store = getStore();
  const [cards, accounts] = await Promise.all([store.listCreditCards(uid), store.listAccounts(uid)]);
  if (!accounts.some((account) => account.id === input.paymentAccountId)) throw new Error("Escolha uma conta válida para pagar a fatura.");
  if (cards.some((card) => card.id !== id && card.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) throw new Error("Já existe um cartão com esse nome.");
  const cardId = id ?? store.newId(uid);
  await store.saveCreditCard(uid, { ...input, id: cardId, name, isDefault: input.isDefault || cards.length === 0 });
}

export async function deleteCreditCard(uid: string, id: string): Promise<void> {
  const store = getStore();
  const card = (await store.listCreditCards(uid)).find((item) => item.id === id);
  if (!card) throw new Error("Cartão não encontrado.");
  if ((await store.listAll(uid)).some((tx) => tx.creditCardId === id)) {
    await store.saveCreditCard(uid, { ...card, isDefault: false, archived: true });
    return;
  }
  await store.deleteCreditCard(uid, id);
}

export function calculateCreditCardAvailableLimit(card: CreditCard, transactions: readonly Transaction[]): number {
  if (Number.isSafeInteger(card.limitUsedCents) && card.limitUsedCents! >= 0) return Math.max(0, card.limitCents - card.limitUsedCents!);
  const used = transactions.filter((tx) => tx.creditCardId === card.id).reduce((sum, tx) => sum + (tx.creditCardPayment ? -tx.amountCents : tx.amountCents), 0);
  return Math.max(0, Math.min(card.limitCents, card.limitCents - used));
}

export async function createCreditCardPayment(uid: string, cardId: string, invoiceKey: string, accountId: string, amountCents: number, date: string): Promise<Transaction> {
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("Informe um valor maior que zero.");
  if (!isValidDateString(date)) throw new Error("Informe uma data válida.");
  if (date > getTodayDateString()) throw new Error("Registre apenas pagamentos já realizados. A data não pode ser futura.");
  const store = getStore();
  const [cards, accounts, transactions, transfers] = await Promise.all([store.listCreditCards(uid), store.listAccounts(uid), store.listAll(uid), listAccountTransfers(uid)]);
  const card = cards.find((item) => item.id === cardId);
  if (!card) throw new Error("Cartão não encontrado.");
  if (!accounts.some((account) => account.id === accountId)) throw new Error("A conta para pagamento não existe.");
  const invoice = calculateCreditCardInvoices(card, transactions).find((item) => item.key === invoiceKey);
  if (!invoice || invoice.remainingCents <= 0) throw new Error("Esta fatura não tem valor pendente.");
  if (amountCents > invoice.remainingCents) throw new Error("O pagamento não pode ser maior que o restante da fatura.");
  const account = accounts.find((item) => item.id === accountId)!;
  if (calculateAccountBalance(account, transactions, transfers) < amountCents) throw new Error("Saldo insuficiente na conta selecionada.");
  const payment: Transaction = {
    id: store.newId(uid), description: `Pagamento da fatura ${card.name}`, amountCents,
    type: "expense", category: CREDIT_CARD_PAYMENT_CATEGORY, accountId, creditCardId: card.id,
    creditCardPayment: true, creditCardInvoiceKey: invoiceKey, date, status: "paid",
  };
  await store.commit(uid, [{ kind: "set", tx: payment }]);
  return payment;
}

export async function reverseCreditCardPayment(uid: string, transactionId: string): Promise<void> {
  const store = getStore();
  const payment = await store.get(uid, transactionId);
  if (!payment?.creditCardPayment) throw new Error("Pagamento de fatura não encontrado.");
  await store.commit(uid, [{ kind: "delete", id: payment.id }]);
}
