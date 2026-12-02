"use client";

import { useEffect, useMemo, useState } from "react";
import { CreditCard as CreditCardIcon, Pencil, Plus, ReceiptText, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { MoneyInput, Sheet } from "@/components/ui";
import { useAccounts, useAllTransactions, useAppData, useCreditCards } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { calculateCreditCardAvailableLimit, calculateCreditCardInvoices, createCreditCardPayment, CREDIT_CARD_BRANDS, deleteCreditCard, reverseCreditCardPayment, saveCreditCard, type CreditCardInvoice } from "@/lib/creditCards";
import { centsToInputString, formatDayLabel, getTodayDateString, parseCurrencyToCents } from "@/lib/format";
import { getCategoryLabel, type CreditCard, type CreditCardBrand } from "@/lib/types";

type CardDraft = Omit<CreditCard, "id">;
const emptyDraft: CardDraft = { name: "", brand: "Visa", icon: "CreditCard", limitCents: 0, closingDay: 10, dueDay: 20, paymentAccountId: "", isDefault: false };
const statusLabel: Record<CreditCardInvoice["status"], string> = { open: "Aberta", closed: "Fechada", overdue: "Vencida", paid: "Paga" };

function CreditCardsContent() {
  const { user } = useAuth();
  const { notifyChange, money } = useAppData();
  const toast = useToast();
  const cardState = useCreditCards();
  const transactionState = useAllTransactions();
  const accountState = useAccounts();
  const cards = useMemo(() => cardState.data ?? [], [cardState.data]);
  const transactions = useMemo(() => transactionState.data ?? [], [transactionState.data]);
  const accounts = accountState.data ?? [];
  const [selectedId, setSelectedId] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CardDraft>(emptyDraft);
  const [limitText, setLimitText] = useState("");
  const [payingInvoice, setPayingInvoice] = useState<CreditCardInvoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentAccountId, setPaymentAccountId] = useState("");
  const [paymentDate, setPaymentDate] = useState(getTodayDateString());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = user!.uid;
  const selected = cards.find((card) => card.id === selectedId) ?? cards.find((card) => card.isDefault) ?? cards[0];
  const invoices = useMemo(() => selected ? calculateCreditCardInvoices(selected, transactions) : [], [selected, transactions]);
  const loading = cardState.loading || transactionState.loading || accountState.loading;
  const loadError = cardState.error ?? transactionState.error ?? accountState.error;

  useEffect(() => { if (!selectedId && cards.length) setSelectedId((cards.find((card) => card.isDefault) ?? cards[0]).id); }, [cards, selectedId]);

  function startCreate() {
    setEditingId(null);
    setDraft({ ...emptyDraft, paymentAccountId: accounts.find((account) => account.isDefault)?.id ?? accounts[0]?.id ?? "", isDefault: cards.every((card) => card.archived) });
    setLimitText(""); setError(null); setEditorOpen(true);
  }
  function startEdit(card: CreditCard) {
    setEditingId(card.id);
    setDraft({ name: card.name, brand: card.brand, icon: card.icon, limitCents: card.limitCents, closingDay: card.closingDay, dueDay: card.dueDay, paymentAccountId: card.paymentAccountId, isDefault: card.isDefault });
    setLimitText(centsToInputString(card.limitCents)); setError(null); setEditorOpen(true);
  }
  async function submitCard(event: React.FormEvent) {
    event.preventDefault();
    if (!user) return;
    const limitCents = parseCurrencyToCents(limitText);
    if (limitCents === null) return setError("Informe um limite maior que zero.");
    setBusy(true); setError(null);
    try {
      await saveCreditCard(uid, { ...draft, limitCents }, editingId ?? undefined);
      notifyChange(); setSelectedId(editingId ?? ""); setEditorOpen(false);
      toast({ message: editingId ? "Cartão atualizado." : "Cartão cadastrado." });
    } catch (err) { setError(err instanceof Error ? err.message : "Não consegui salvar o cartão."); }
    finally { setBusy(false); }
  }
  async function removeCard(card: CreditCard) {
    if (!window.confirm(`Excluir o cartão ${card.name}? Cartões com compras ou pagamentos no histórico não podem ser excluídos.`)) return;
    setBusy(true);
    try { await deleteCreditCard(uid, card.id); notifyChange(); setSelectedId(""); toast({ message: card.archived ? "Cartão já estava arquivado." : transactions.some((tx) => tx.creditCardId === card.id) ? "Cartão arquivado para preservar compras, faturas e pagamentos anteriores." : "Cartão excluído." }); }
    catch (err) { toast({ tone: "error", message: err instanceof Error ? err.message : "Não consegui excluir o cartão." }); }
    finally { setBusy(false); }
  }
  function startPayment(invoice: CreditCardInvoice) {
    if (!selected) return;
    setPayingInvoice(invoice); setPaymentAmount(centsToInputString(invoice.remainingCents)); setPaymentAccountId(selected.paymentAccountId); setPaymentDate(getTodayDateString()); setError(null);
  }
  async function submitPayment(event: React.FormEvent) {
    event.preventDefault();
    if (!user || !selected || !payingInvoice) return;
    const amountCents = parseCurrencyToCents(paymentAmount);
    if (amountCents === null) return setError("Informe um pagamento maior que zero.");
    setBusy(true); setError(null);
    try {
      await createCreditCardPayment(uid, selected.id, payingInvoice.key, paymentAccountId, amountCents, paymentDate);
      notifyChange(); setPayingInvoice(null); toast({ message: "Pagamento registrado e debitado da conta selecionada." });
    } catch (err) { setError(err instanceof Error ? err.message : "Não consegui registrar o pagamento."); }
    finally { setBusy(false); }
  }
  async function cancelPayment(payment: CreditCardInvoice["payments"][number]) {
    if (!window.confirm("Estornar este pagamento? O saldo da conta será recomposto e o valor voltará para a fatura.")) return;
    setBusy(true);
    try { await reverseCreditCardPayment(uid, payment.id); notifyChange(); toast({ message: "Pagamento estornado e fatura recalculada." }); }
    catch (err) { toast({ tone: "error", message: err instanceof Error ? err.message : "Não consegui estornar o pagamento." }); }
    finally { setBusy(false); }
  }

  return <AppShell title="Cartões de crédito">
    <div className="mx-auto max-w-5xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-ink-2">Acompanhe limites, compras e pagamentos das faturas.</p><button className="btn btn-primary" disabled={accounts.length === 0} onClick={startCreate}><Plus className="h-4 w-4"/> Novo cartão</button></div>
      {!loading && accounts.length === 0 ? <p className="rounded-xl border-2 border-hair bg-inset p-3 text-sm">Cadastre uma <Link href="/contas" className="font-bold text-good underline">conta financeira</Link> antes de criar cartões; ela será usada para pagar as faturas.</p> : null}
      {loading ? <LoadingState/> : loadError ? <ErrorState message={loadError} onRetry={() => { cardState.reload(); transactionState.reload(); accountState.reload(); }}/> : cards.length === 0 ? <EmptyState title="Nenhum cartão cadastrado" description="Cadastre um cartão para lançar compras no crédito e acompanhar as faturas." action={<button className="btn btn-primary" onClick={startCreate}><Plus className="h-4 w-4"/> Cadastrar cartão</button>}/> : <>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cards.map((card) => {
          const available = calculateCreditCardAvailableLimit(card, transactions);
          const active = selected?.id === card.id;
          return <section key={card.id} className={`card p-4 ${active ? "border-teal" : ""}`}>
            <button type="button" onClick={() => setSelectedId(card.id)} className="w-full text-left" aria-pressed={active}>
              <span className="flex items-start gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal/20 text-good"><CreditCardIcon className="h-6 w-6"/></span><span className="min-w-0 flex-1"><span className="block truncate font-bold">{card.name}{card.isDefault ? " · Padrão" : ""}</span><span className="text-xs text-ink-2">{card.brand} · fecha dia {card.closingDay} · vence dia {card.dueDay}</span></span></span>
              <span className="mt-4 block text-xs text-ink-2">Disponível de {money(card.limitCents)}</span><span className="block text-xl font-bold tabular-nums">{money(available)}</span>
            </button>
            <div className="mt-3 flex items-center justify-between gap-1"><span className="text-xs text-ink-2">{card.archived ? "Arquivado · histórico preservado" : ""}</span><span className="flex gap-1"><button className="icon-btn" aria-label={`Editar ${card.name}`} disabled={card.archived} onClick={() => startEdit(card)}><Pencil className="h-4 w-4"/></button>{!card.archived ? <button className="icon-btn text-bad" aria-label={`Excluir ${card.name}`} onClick={() => void removeCard(card)}><Trash2 className="h-4 w-4"/></button> : null}</span></div>
          </section>;
        })}</div>
        {selected ? <section className="space-y-3"><div className="flex items-center gap-2 px-1"><ReceiptText className="h-5 w-5"/><h2 className="text-lg font-bold">Faturas · {selected.name}</h2></div>
          {invoices.length === 0 ? <p className="card p-4 text-sm text-ink-2">Ainda não há faturas para este cartão.</p> : invoices.map((invoice) => <article key={invoice.key} className="card overflow-hidden">
            <header className="flex flex-wrap items-center gap-3 border-b-2 border-hair p-4"><div className="min-w-0 flex-1"><h3 className="font-bold">Fatura {invoice.periodMonth}</h3><p className="text-xs text-ink-2">{invoice.status === "open" ? `Fecha em ${formatDayLabel(invoice.closingDate)}` : `Vencimento ${formatDayLabel(invoice.dueDate)}`} · <span className={invoice.status === "overdue" ? "font-bold text-bad" : ""}>{statusLabel[invoice.status]}</span></p></div><div className="text-right"><p className="text-lg font-bold tabular-nums">{money(invoice.remainingCents)}</p><p className="text-xs text-ink-2">de {money(invoice.totalCents)} restantes</p></div>{invoice.remainingCents > 0 ? <button className="btn btn-ghost" onClick={() => startPayment(invoice)}>Pagar fatura</button> : null}</header>
            {invoice.purchases.length ? <ul className="divide-y-2 divide-hair px-4">{invoice.purchases.map((purchase) => <li key={purchase.id} className="flex items-center gap-3 py-3"><Link href={`/lancamentos/${purchase.id}`} className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{purchase.description}</span><span className="text-xs text-ink-2">{getCategoryLabel(purchase.category)} · {formatDayLabel(purchase.date)} · {purchase.installmentIndex ? `Parcela ${purchase.installmentIndex}/${purchase.installmentTotal}` : "Compra"}</span></Link><span className="text-sm font-bold tabular-nums">{money(purchase.amountCents)}</span></li>)}</ul> : <p className="px-4 py-3 text-sm text-ink-2">Nenhuma compra nesta fatura.</p>}
            {invoice.payments.length ? <ul className="border-t-2 border-hair bg-inset/40 px-4">{invoice.payments.map((payment) => <li key={payment.id} className="flex items-center gap-3 py-2 text-sm"><span className="min-w-0 flex-1">Pagamento pela {accounts.find((account) => account.id === payment.accountId)?.name ?? "conta"} · {formatDayLabel(payment.date)}</span><span className="font-bold tabular-nums">− {money(payment.amountCents)}</span><button className="icon-btn text-bad" aria-label="Estornar pagamento" disabled={busy} onClick={() => void cancelPayment(payment)}><RotateCcw className="h-4 w-4"/></button></li>)}</ul> : null}
          </article>)}
        </section> : null}
      </>}
    </div>
    <Sheet open={editorOpen} onClose={() => setEditorOpen(false)} title={editingId ? "Editar cartão" : "Novo cartão"}>
      <form onSubmit={(event) => void submitCard(event)} className="space-y-4">
        <label className="block text-sm font-bold">Nome do cartão<input className="field mt-1" required minLength={2} maxLength={50} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Meu cartão"/></label>
        <label className="block text-sm font-bold">Bandeira<select className="field mt-1" value={draft.brand} onChange={(event) => setDraft({ ...draft, brand: event.target.value as CreditCardBrand })}>{CREDIT_CARD_BRANDS.map((brand) => <option key={brand}>{brand}</option>)}</select></label>
        <div><label htmlFor="card-limit" className="mb-1.5 block text-sm font-bold">Limite total</label><MoneyInput id="card-limit" value={limitText} onChange={setLimitText}/></div>
        <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-bold">Dia de fechamento<input type="number" min={1} max={31} required className="field mt-1" value={draft.closingDay} onChange={(event) => setDraft({ ...draft, closingDay: Number(event.target.value) })}/></label><label className="block text-sm font-bold">Dia de vencimento<input type="number" min={1} max={31} required className="field mt-1" value={draft.dueDay} onChange={(event) => setDraft({ ...draft, dueDay: Number(event.target.value) })}/></label></div>
        <label className="block text-sm font-bold">Conta para pagar a fatura<select className="field mt-1" required value={draft.paymentAccountId} onChange={(event) => setDraft({ ...draft, paymentAccountId: event.target.value })}><option value="">Selecione</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#00aaa6]" checked={draft.isDefault} onChange={(event) => setDraft({ ...draft, isDefault: event.target.checked })}/>Definir como cartão padrão</label>
        {error ? <p role="alert" className="text-sm text-bad">{error}</p> : null}<button className="btn btn-primary w-full" disabled={busy || accounts.length === 0}>{busy ? "Salvando…" : "Salvar cartão"}</button>
      </form>
    </Sheet>
    <Sheet open={Boolean(payingInvoice)} onClose={() => setPayingInvoice(null)} title="Pagar fatura">
      {payingInvoice ? <form onSubmit={(event) => void submitPayment(event)} className="space-y-4">
        <p className="text-sm">Restante da fatura: <strong>{money(payingInvoice.remainingCents)}</strong>. Você pode pagar uma parte ou quitar o total.</p>
        <div><label htmlFor="card-payment-amount" className="mb-1.5 block text-sm font-bold">Valor do pagamento</label><MoneyInput id="card-payment-amount" value={paymentAmount} onChange={setPaymentAmount}/></div>
        <label className="block text-sm font-bold">Conta de pagamento<select className="field mt-1" required value={paymentAccountId} onChange={(event) => setPaymentAccountId(event.target.value)}>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        <label className="block text-sm font-bold">Data do pagamento<input type="date" required className="field mt-1" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)}/></label>
        {error ? <p role="alert" className="text-sm text-bad">{error}</p> : null}<button className="btn btn-primary w-full" disabled={busy}>{busy ? "Registrando…" : "Confirmar pagamento"}</button>
      </form> : null}
    </Sheet>
  </AppShell>;
}

export default function CreditCardsPage() { return <AuthGuard><CreditCardsContent/></AuthGuard>; }
