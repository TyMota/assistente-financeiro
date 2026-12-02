import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateCreditCardAvailableLimit, calculateCreditCardInvoices, createCreditCardPayment, deleteCreditCard, listCreditCards, reverseCreditCardPayment, saveCreditCard } from "../creditCards";
import { calculateAccountBalance, calculateMonthSummary, isConventionalTransaction } from "../finance";
import { createInstallmentTransactions, createTransaction, listAllTransactions } from "../transactions";
import { getStore } from "../store";
import type { CreditCard, Transaction } from "../types";

const card: CreditCard = { id: "c1", name: "Principal", brand: "Visa", icon: "CreditCard", limitCents: 500_000, closingDay: 10, dueDay: 20, paymentAccountId: "bank", isDefault: true };
const tx = (value: Partial<Transaction>): Transaction => ({ id: "t", description: "Compra", amountCents: 100_000, type: "expense", category: "food", date: "2026-12-05", status: "paid", ...value });

const uid = "credit-card-test";
const cardInput = { name: "Principal", brand: "Visa" as const, icon: "CreditCard", limitCents: 100_000, closingDay: 10, dueDay: 20, paymentAccountId: "bank", isDefault: true };

beforeEach(async () => {
  const values = new Map<string, string>();
  vi.stubGlobal("window", { localStorage: { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value), removeItem: (key: string) => void values.delete(key) } });
  vi.useFakeTimers({ now: new Date(2026, 11, 10, 12), toFake: ["Date"] });
  await getStore().saveAccount(uid, { id: "bank", name: "Conta corrente", icon: "Landmark", initialBalanceCents: 50_000, type: "checking", isDefault: true });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("faturas de cartão", () => {
  it("atribui compras ao ciclo após o fechamento e calcula pagamentos parciais", () => {
    const purchase = tx({ id: "purchase", date: "2026-12-05", creditCardId: card.id });
    const payment = tx({ id: "payment", description: "Pagamento", amountCents: 40_000, category: "credit_card_payment", accountId: "bank", creditCardId: card.id, creditCardPayment: true, creditCardInvoiceKey: "c1:2026-12" });
    const invoices = calculateCreditCardInvoices(card, [purchase, payment], "2026-12-15");
    const invoice = invoices.find((item) => item.key === "c1:2026-12")!;
    expect(invoice.dueDate).toBe("2027-01-20");
    expect(invoice.status).toBe("closed");
    expect(invoice.remainingCents).toBe(60_000);
    expect(invoice.payments).toHaveLength(1);
  });

  it("cadastra, edita, define padrão e exclui cartão sem histórico", async () => {
    await saveCreditCard(uid, cardInput);
    const first = (await listCreditCards(uid))[0];
    await saveCreditCard(uid, { ...cardInput, name: "Reserva", isDefault: true });
    const cards = await listCreditCards(uid);
    expect(cards.filter((item) => item.isDefault)).toHaveLength(1);
    await saveCreditCard(uid, { ...cardInput, name: "Principal editado", limitCents: 120_000 }, first.id);
    expect((await listCreditCards(uid)).find((item) => item.id === first.id)).toMatchObject({ name: "Principal editado", limitCents: 120_000 });
    await deleteCreditCard(uid, cards.find((item) => item.name === "Reserva")!.id);
    expect(await listCreditCards(uid)).toHaveLength(1);
  });

  it("registra compra parcelada, pagamentos parciais/totais, atualiza saldo e permite estorno", async () => {
    await saveCreditCard(uid, cardInput);
    const savedCard = (await listCreditCards(uid))[0];
    await createTransaction(uid, { description: "Compra única", amountCents: 30_000, type: "expense", category: "food", creditCardId: savedCard.id, date: "2026-12-05", status: "paid" });
    await createInstallmentTransactions(uid, { description: "Compra parcelada", totalCents: 60_000, category: "food", creditCardId: savedCard.id, baseDate: "2026-12-05", count: 3 });
    expect(calculateCreditCardAvailableLimit(savedCard, await listAllTransactions(uid))).toBe(10_000);
    const invoice = calculateCreditCardInvoices(savedCard, await listAllTransactions(uid)).find((item) => item.key === `${savedCard.id}:2026-12`)!;
    expect(invoice.totalCents).toBe(50_000);
    const partial = await createCreditCardPayment(uid, savedCard.id, invoice.key, "bank", 5_000, "2026-12-10");
    let all = await listAllTransactions(uid);
    expect(calculateCreditCardInvoices(savedCard, all).find((item) => item.key === invoice.key)?.remainingCents).toBe(45_000);
    expect(calculateAccountBalance({ id: "bank", initialBalanceCents: 50_000 }, all)).toBe(45_000);
    const final = await createCreditCardPayment(uid, savedCard.id, invoice.key, "bank", 45_000, "2026-12-10");
    all = await listAllTransactions(uid);
    expect(calculateCreditCardInvoices(savedCard, all).find((item) => item.key === invoice.key)?.remainingCents).toBe(0);
    expect(calculateAccountBalance({ id: "bank", initialBalanceCents: 50_000 }, all)).toBe(0);
    await reverseCreditCardPayment(uid, final.id);
    await reverseCreditCardPayment(uid, partial.id);
    all = await listAllTransactions(uid);
    expect(calculateAccountBalance({ id: "bank", initialBalanceCents: 50_000 }, all)).toBe(50_000);
    expect(calculateCreditCardAvailableLimit(savedCard, all)).toBe(10_000);
  });

  it("recusa excluir um cartão com histórico e o arquiva para preservar os vínculos", async () => {
    await saveCreditCard(uid, cardInput);
    const savedCard = (await listCreditCards(uid))[0];
    await createTransaction(uid, { description: "Compra histórica", amountCents: 1_000, type: "expense", category: "food", creditCardId: savedCard.id, date: "2026-12-05", status: "paid" });
    await deleteCreditCard(uid, savedCard.id);
    expect(await listCreditCards(uid)).toMatchObject([{ id: savedCard.id, archived: true, isDefault: false }]);
    await expect(createTransaction(uid, { description: "Nova compra", amountCents: 1_000, type: "expense", category: "food", creditCardId: savedCard.id, date: "2026-12-05", status: "paid" })).rejects.toThrow("Escolha um cartão válido.");
  });

  it("compromete limite pela compra e o recompõe com pagamento sem duplicar despesa", () => {
    const purchase = tx({ id: "purchase", creditCardId: card.id });
    const payment = tx({ id: "payment", amountCents: 40_000, category: "credit_card_payment", accountId: "bank", creditCardId: card.id, creditCardPayment: true });
    expect(calculateCreditCardAvailableLimit(card, [purchase, payment])).toBe(440_000);
    expect(isConventionalTransaction(payment)).toBe(false);
    expect(calculateMonthSummary([purchase, payment]).totalExpenseCents).toBe(100_000);
    expect(calculateAccountBalance({ id: "bank", initialBalanceCents: 500_000 }, [purchase, payment])).toBe(460_000);
  });
});
