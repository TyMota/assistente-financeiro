"use client";

import { useState } from "react";
import { ArrowLeftRight, Banknote, Bitcoin, BriefcaseBusiness, Building2, ChartNoAxesCombined, CircleDollarSign, Coins, CreditCard, Gem, Landmark, Pencil, PiggyBank, Plus, Trash2, TrendingUp, Wallet } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AccountBalanceSummary } from "@/components/AccountBalanceSummary";
import { AuthGuard } from "@/components/AuthGuard";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { MoneyInput, Sheet } from "@/components/ui";
import { useAccounts, useAccountTransfers, useAccountTypes, useAllTransactions, useAppData } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { accountTypeLabel, createAccountTransfer, deleteAccount, deleteAccountTransfer, saveAccount } from "@/lib/financialAccounts";
import { calculateAccountBalance } from "@/lib/finance";
import { formatDayLabel, getTodayDateString, parseCurrencyToCents } from "@/lib/format";
import { getStore } from "@/lib/store";
import { getAccountTypeOptions, type FinancialAccount, type FinancialAccountType } from "@/lib/types";

const ICONS = { Wallet, Landmark, CreditCard, Banknote, PiggyBank, BriefcaseBusiness, CircleDollarSign, Building2 };
const TYPE_ICONS = { Wallet, Landmark, CreditCard, Banknote, PiggyBank, BriefcaseBusiness, CircleDollarSign, Building2, TrendingUp, ChartNoAxesCombined, Coins, Bitcoin, Gem };
const DEFAULT_DRAFT = { name: "", icon: "Wallet", type: "checking" as FinancialAccountType, initialBalanceCents: 0, isDefault: false };

function AccountsContent() {
  const { user } = useAuth();
  const { notifyChange, money } = useAppData();
  const toast = useToast();
  const accountsState = useAccounts();
  const typesState = useAccountTypes();
  const transactionsState = useAllTransactions();
  const transfersState = useAccountTransfers();
  const accounts = accountsState.data ?? [];
  const transactions = transactionsState.data ?? [];
  const transfers = transfersState.data ?? [];
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<FinancialAccount | null>(null);
  const [draft, setDraft] = useState(DEFAULT_DRAFT);
  const [balanceText, setBalanceText] = useState("");
  const [deleting, setDeleting] = useState<FinancialAccount | null>(null);
  const [replacement, setReplacement] = useState("");
  const [linkedCount, setLinkedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState<string | null>(null);
  const [transferDraft, setTransferDraft] = useState({ fromAccountId: "", toAccountId: "", amount: "", description: "", date: getTodayDateString() });
  const uid = user!.uid;

  function startCreate() {
    setEditing(null);
    setDraft({ ...DEFAULT_DRAFT, type: (typesState.data ?? getAccountTypeOptions())[0]?.id ?? "", isDefault: accounts.length === 0 });
    setBalanceText("");
    setEditorOpen(true);
  }
  function startTransfer() {
    setEditingTransfer(null);
    const from = accounts.find((account) => account.isDefault) ?? accounts[0];
    const to = accounts.find((account) => account.id !== from?.id);
    setTransferDraft({ fromAccountId: from?.id ?? "", toAccountId: to?.id ?? "", amount: "", description: "", date: getTodayDateString() });
    setTransferOpen(true);
  }
  function startEditTransfer(transfer: (typeof transfers)[number]) {
    setEditingTransfer(transfer.id);
    setTransferDraft({ fromAccountId: transfer.fromAccountId, toAccountId: transfer.toAccountId, amount: `${(transfer.amountCents / 100).toFixed(2).replace(".", ",")}`, description: transfer.description, date: transfer.date });
    setTransferOpen(true);
  }
  async function submitTransfer(event: React.FormEvent) {
    event.preventDefault();
    const amountCents = parseCurrencyToCents(transferDraft.amount);
    if (amountCents === null) return toast({ tone: "error", message: "Informe um valor maior que zero." });
    setBusy(true);
    try {
      await createAccountTransfer(uid, { fromAccountId: transferDraft.fromAccountId, toAccountId: transferDraft.toAccountId, amountCents, description: transferDraft.description, date: transferDraft.date }, editingTransfer ?? undefined);
      notifyChange(); setTransferOpen(false); setEditingTransfer(null); toast({ message: editingTransfer ? "Transferência atualizada." : "Transferência registrada sem alterar receitas ou despesas." });
    } catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui registrar a transferência." }); }
    finally { setBusy(false); }
  }
  async function removeTransfer(id: string) {
    if (!window.confirm("Excluir esta transferência? Os saldos serão recalculados e o restante do histórico será preservado.")) return;
    setBusy(true);
    try { await deleteAccountTransfer(uid, id); notifyChange(); toast({ message: "Transferência excluída; saldos recalculados." }); }
    catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui excluir a transferência." }); }
    finally { setBusy(false); }
  }
  function startEdit(account: FinancialAccount) {
    setEditing(account);
    setDraft({ name: account.name, icon: account.icon, type: account.type, initialBalanceCents: account.initialBalanceCents, isDefault: account.isDefault });
    setBalanceText(`${account.initialBalanceCents < 0 ? "-" : ""}${(Math.abs(account.initialBalanceCents) / 100).toFixed(2).replace(".", ",")}`);
    setEditorOpen(true);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const normalizedBalance = balanceText.trim().replace(",", ".");
    if (normalizedBalance && !/^-?\d+(\.\d{1,2})?$/.test(normalizedBalance)) return toast({ tone: "error", message: "Informe um saldo inicial válido, como 1250,00." });
    const numericBalance = normalizedBalance ? Number(normalizedBalance) : 0;
    if (!Number.isFinite(numericBalance) || !Number.isSafeInteger(Math.round(numericBalance * 100))) return toast({ tone: "error", message: "Informe um saldo inicial válido." });
    const initialBalanceCents = Math.round(numericBalance * 100);
    setBusy(true);
    try {
      await saveAccount(uid, { ...draft, initialBalanceCents }, editing?.id);
      notifyChange(); setEditorOpen(false); toast({ message: "Conta salva." });
    } catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui salvar a conta." }); }
    finally { setBusy(false); }
  }
  async function askDelete(account: FinancialAccount) {
    setDeleting(account); setReplacement("");
    try {
      const recurrences = await getStore().listRecurrences(uid);
      setLinkedCount(transactions.filter((tx) => tx.accountId === account.id).length + recurrences.filter((item) => item.accountId === account.id).length + transfers.filter((item) => item.fromAccountId === account.id || item.toAccountId === account.id).length);
    } catch { setDeleting(null); toast({ tone: "error", message: "Não consegui verificar os vínculos desta conta." }); }
  }
  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try { await deleteAccount(uid, deleting.id, replacement || undefined); notifyChange(); setDeleting(null); toast({ message: "Conta excluída; movimentações preservadas." }); }
    catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui excluir a conta." }); }
    finally { setBusy(false); }
  }
  const loading = accountsState.loading || transactionsState.loading || transfersState.loading;
  const error = accountsState.error ?? transactionsState.error ?? transfersState.error;
  const unassigned = transactions.filter((tx) => !tx.accountId).length;
  const needsDestination = Boolean(deleting && (linkedCount > 0 || deleting.initialBalanceCents !== 0));

  return <AppShell title="Contas">
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-ink-2">Acompanhe os saldos por conta. Transferências entre contas não entram como receita ou despesa.</p><div className="flex gap-2"><button className="btn btn-ghost" disabled={accounts.length < 2} onClick={startTransfer}><ArrowLeftRight className="h-4 w-4"/> Transferir</button><button className="btn btn-primary" onClick={startCreate}><Plus className="h-4 w-4"/> Nova conta</button></div></div>
      {!loading && !error ? <AccountBalanceSummary accounts={accounts} transactions={transactions} transfers={transfers}/> : null}
      {unassigned > 0 ? <p className="rounded-xl border-2 border-hair bg-inset p-3 text-sm">{unassigned} lançamento(s) antigo(s) ainda sem conta. Eles seguem no histórico geral; edite-os para vinculá-los a uma conta.</p> : null}
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={() => { accountsState.reload(); transactionsState.reload(); transfersState.reload(); }}/> : accounts.length === 0 ? <EmptyState title="Nenhuma conta cadastrada" description="Cadastre uma conta para vincular receitas e despesas e acompanhar seus saldos."/> : <div className="grid gap-4 sm:grid-cols-2">{accounts.map((account) => { const Icon = ICONS[account.icon as keyof typeof ICONS] ?? Wallet; const typeOption = (typesState.data ?? getAccountTypeOptions()).find((item) => item.id === account.type); const TypeIcon = TYPE_ICONS[typeOption?.icon as keyof typeof TYPE_ICONS] ?? CircleDollarSign; const balance = calculateAccountBalance(account, transactions, transfers); return <section key={account.id} className="card p-5"><div className="flex items-start gap-3"><span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal/20 text-good"><Icon className="h-6 w-6"/></span><div className="min-w-0 flex-1"><h2 className="truncate text-lg font-bold">{account.name}</h2><p className="flex items-center gap-1.5 text-sm text-ink-2"><TypeIcon className="h-3.5 w-3.5" style={{ color: typeOption?.color }}/>{accountTypeLabel(account.type)}{account.isDefault ? " · Padrão" : ""}</p></div><button className="icon-btn" aria-label={`Editar ${account.name}`} onClick={() => startEdit(account)}><Pencil className="h-4 w-4"/></button><button className="icon-btn text-bad" aria-label={`Excluir ${account.name}`} onClick={() => void askDelete(account)}><Trash2 className="h-4 w-4"/></button></div><p className="mt-5 text-xs text-ink-2">Saldo atual</p><p className="text-2xl font-bold tabular-nums">{money(balance)}</p><p className="mt-1 text-xs text-ink-2">Saldo inicial {money(account.initialBalanceCents)}</p></section>; })}</div>}
      {transfers.length ? <section className="card p-4 sm:p-5"><h2 className="mb-3 text-base font-bold">Transferências entre contas</h2><ul className="divide-y-2 divide-hair">{transfers.map((transfer) => <li key={transfer.id} className="flex items-center gap-2 py-3"><ArrowLeftRight className="h-4 w-4 shrink-0 text-ink-2"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold">{transfer.fromAccountName ?? accounts.find((account) => account.id === transfer.fromAccountId)?.name ?? "Conta"} → {transfer.toAccountName ?? accounts.find((account) => account.id === transfer.toAccountId)?.name ?? "Conta"}</span><span className="text-xs text-ink-2">{transfer.description} · {formatDayLabel(transfer.date)}{transfer.status === "pending" ? " · Agendada" : ""}</span></span><strong className="shrink-0 text-sm tabular-nums">{money(transfer.amountCents)}</strong><button className="icon-btn" aria-label="Editar transferência" disabled={busy} onClick={() => startEditTransfer(transfer)}><Pencil className="h-4 w-4"/></button><button className="icon-btn text-bad" aria-label="Excluir transferência" disabled={busy} onClick={() => void removeTransfer(transfer.id)}><Trash2 className="h-4 w-4"/></button></li>)}</ul></section> : null}
    </div>
    <Sheet open={editorOpen} onClose={() => setEditorOpen(false)} title={editing ? "Editar conta" : "Nova conta"}>
      <form onSubmit={(e) => void submit(e)} className="space-y-5">
        <label className="block text-sm font-bold">Nome<input className="field mt-1" maxLength={50} minLength={2} required value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })}/></label>
        <fieldset><legend className="mb-2 text-sm font-bold">Tipo de conta</legend><div className="grid grid-cols-2 gap-2">{(typesState.data ?? getAccountTypeOptions()).map((item) => { const TypeIcon = TYPE_ICONS[item.icon as keyof typeof TYPE_ICONS] ?? CircleDollarSign; return <button key={item.id} type="button" aria-pressed={draft.type === item.id} onClick={() => setDraft({ ...draft, type: item.id })} className="flex min-h-12 items-center gap-2 rounded-xl border-2 border-hair px-3 text-left text-sm aria-pressed:border-navy aria-pressed:bg-inset"><TypeIcon className="h-4 w-4 shrink-0" style={{ color: item.color }}/><span className="truncate">{item.label}</span></button>; })}</div></fieldset>
        <div><p className="mb-2 text-sm font-bold">Ícone</p><div className="grid grid-cols-4 gap-2">{Object.entries(ICONS).map(([name, Icon]) => <button key={name} type="button" aria-label={name} aria-pressed={draft.icon === name} onClick={() => setDraft({ ...draft, icon: name })} className="flex h-12 items-center justify-center rounded-xl border-2 border-hair aria-pressed:border-teal aria-pressed:bg-good-soft"><Icon className="h-5 w-5"/></button>)}</div></div>
        <label className="block text-sm font-bold" htmlFor="account-balance">Saldo inicial<input id="account-balance" className="field mt-1" inputMode="decimal" placeholder="0,00 ou -0,00" value={balanceText} onChange={(e) => setBalanceText(e.target.value.replace(/[^0-9,.-]/g, ""))}/><span className="mt-1 block text-xs font-normal text-ink-2">Use “-” antes do valor para saldo negativo.</span></label>
        <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="h-5 w-5 accent-[#00aaa6]" checked={draft.isDefault} onChange={(e) => setDraft({ ...draft, isDefault: e.target.checked })}/>Definir como conta padrão</label>
        <button className="btn btn-primary w-full" disabled={busy}>Salvar conta</button>
      </form>
    </Sheet>
    <Sheet open={transferOpen} onClose={() => { setTransferOpen(false); setEditingTransfer(null); }} title={editingTransfer ? "Editar transferência" : "Transferir entre contas"}>
      <form onSubmit={(event) => void submitTransfer(event)} className="space-y-4">
        <label className="block text-sm font-bold">Conta de origem<select className="field mt-1" required value={transferDraft.fromAccountId} onChange={(event) => setTransferDraft({ ...transferDraft, fromAccountId: event.target.value, toAccountId: transferDraft.toAccountId === event.target.value ? "" : transferDraft.toAccountId })}><option value="">Selecione</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        <label className="block text-sm font-bold">Conta de destino<select className="field mt-1" required value={transferDraft.toAccountId} onChange={(event) => setTransferDraft({ ...transferDraft, toAccountId: event.target.value })}><option value="">Selecione</option>{accounts.filter((account) => account.id !== transferDraft.fromAccountId).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
        <div><label htmlFor="transfer-amount" className="mb-1.5 block text-sm font-bold">Valor</label><MoneyInput id="transfer-amount" value={transferDraft.amount} onChange={(amount) => setTransferDraft({ ...transferDraft, amount })}/></div>
        <label className="block text-sm font-bold">Descrição<input className="field mt-1" maxLength={120} value={transferDraft.description} onChange={(event) => setTransferDraft({ ...transferDraft, description: event.target.value })} placeholder="Transferência entre contas"/></label>
        <label className="block text-sm font-bold">Data<input type="date" className="field mt-1" required value={transferDraft.date} onChange={(event) => setTransferDraft({ ...transferDraft, date: event.target.value })}/></label>
        <button className="btn btn-primary w-full" disabled={busy}>{editingTransfer ? "Salvar alterações" : "Registrar transferência"}</button>
      </form>
    </Sheet>
    <Sheet open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Excluir conta">
      <p className="mb-4 text-sm">{needsDestination ? `Esta conta tem ${linkedCount} movimentação(ões)/recorrência(s) ou saldo inicial. Transfira os vínculos e incorpore o saldo inicial a outra conta para preservar o histórico.` : "A conta não possui saldo inicial nem movimentações vinculadas."}</p>
      {needsDestination ? <label className="mb-4 block text-sm font-bold">Transferir para<select className="field mt-1" required value={replacement} onChange={(e) => setReplacement(e.target.value)}><option value="">Selecione outra conta</option>{accounts.filter((item) => item.id !== deleting?.id).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label> : null}
      <div className="space-y-3"><button className="btn btn-danger w-full" disabled={busy || (needsDestination && !replacement)} onClick={() => void confirmDelete()}>Excluir conta</button><button className="btn btn-ghost w-full" onClick={() => setDeleting(null)}>Cancelar</button></div>
    </Sheet>
  </AppShell>;
}

export default function AccountsPage() { return <AuthGuard><AccountsContent/></AuthGuard>; }
