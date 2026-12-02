"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { BackButton } from "@/components/BackButton";
import { TransactionForm, type TransactionPlan } from "@/components/TransactionForm";
import { MoneyInput, Segmented } from "@/components/ui";
import { useAccounts, useAppData } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { reactToTransaction } from "@/lib/papiVoice";
import { createRecurrence } from "@/lib/recurrences";
import { createInstallmentTransactions, createTransaction } from "@/lib/transactions";
import { createAccountTransfer } from "@/lib/financialAccounts";
import { getTodayDateString, parseCurrencyToCents } from "@/lib/format";
import type { TransactionInput } from "@/lib/types";

function NewTransactionContent() {
  const { user } = useAuth();
  const { notifyChange } = useAppData();
  const toast = useToast();
  const router = useRouter();
  const accountsState = useAccounts();
  const accounts = accountsState.data ?? [];
  const [entryKind, setEntryKind] = useState("transaction");
  const [transfer, setTransfer] = useState({ fromAccountId: "", toAccountId: "", amount: "", date: getTodayDateString(), description: "" });
  const [busy, setBusy] = useState(false);

  async function handleCreate(input: TransactionInput, plan: TransactionPlan) {
    if (!user) return;
    if (plan.kind === "installments") {
      await createInstallmentTransactions(user.uid, {
        description: input.description,
        totalCents: input.amountCents,
        category: input.category,
        accountId: input.accountId,
        creditCardId: input.creditCardId,
        baseDate: input.date,
        count: plan.count,
        startsNextMonth: plan.startsNextMonth,
        firstStatus: input.status,
      });
    } else if (plan.kind === "monthly") {
      await createRecurrence(
        user.uid,
        {
          description: input.description,
          amountCents: input.amountCents,
          type: input.type,
          category: input.category,
          accountId: input.accountId,
          dayOfMonth: Number(input.date.slice(8)),
          startMonth: input.date.slice(0, 7),
          active: true,
        },
        input.status,
      );
    } else {
      await createTransaction(user.uid, input);
    }
    notifyChange();
    toast({ message: `Anotado. ${reactToTransaction(input)}` });
    router.push(`/lancamentos?month=${input.date.slice(0, 7)}`);
  }

  async function handleTransfer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const amountCents = parseCurrencyToCents(transfer.amount);
    if (amountCents === null) return toast({ tone: "error", message: "Informe um valor maior que zero." });
    setBusy(true);
    try {
      await createAccountTransfer(user.uid, { ...transfer, amountCents });
      notifyChange();
      toast({ message: "Transferência registrada entre as contas." });
      router.push(`/lancamentos?month=${transfer.date.slice(0, 7)}&type=transfer`);
    } catch (error) {
      toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui registrar a transferência." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="Novo lançamento">
      <div className="mx-auto max-w-xl">
        <BackButton />
        <div className="card p-5 sm:p-6">
          <Segmented label="Tipo de movimentação" value={entryKind} onChange={setEntryKind} options={[{ value: "transaction", label: "Receita ou despesa" }, { value: "transfer", label: "Transferência" }]} />
          {entryKind === "transaction" ? <div className="mt-5"><TransactionForm onSubmit={handleCreate} submitLabel="Anote aí, Papi" /></div> : (
            <form onSubmit={(event) => void handleTransfer(event)} className="mt-5 space-y-4">
              {accountsState.error ? <p className="text-sm text-bad">{accountsState.error}</p> : null}
              {accounts.length < 2 ? <p className="rounded-xl bg-inset p-3 text-sm text-ink-2">Cadastre pelo menos duas contas para fazer uma transferência.</p> : null}
              <label className="block text-sm font-bold">Conta de origem<select className="field mt-1" required value={transfer.fromAccountId} onChange={(event) => setTransfer({ ...transfer, fromAccountId: event.target.value, toAccountId: transfer.toAccountId === event.target.value ? "" : transfer.toAccountId })}><option value="">Selecione</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}{account.isDefault ? " · Padrão" : ""}</option>)}</select></label>
              <label className="block text-sm font-bold">Conta de destino<select className="field mt-1" required value={transfer.toAccountId} onChange={(event) => setTransfer({ ...transfer, toAccountId: event.target.value })}><option value="">Selecione</option>{accounts.filter((account) => account.id !== transfer.fromAccountId).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
              <div><label htmlFor="new-transfer-amount" className="mb-1.5 block text-sm font-bold">Valor</label><MoneyInput id="new-transfer-amount" value={transfer.amount} onChange={(amount) => setTransfer({ ...transfer, amount })}/></div>
              <label className="block text-sm font-bold">Data<input type="date" required className="field mt-1" value={transfer.date} onChange={(event) => setTransfer({ ...transfer, date: event.target.value })}/></label>
              <label className="block text-sm font-bold">Descrição ou observação (opcional)<input className="field mt-1" maxLength={120} value={transfer.description} onChange={(event) => setTransfer({ ...transfer, description: event.target.value })} placeholder="Transferência entre contas"/></label>
              <button className="btn btn-primary w-full" disabled={busy || accounts.length < 2 || accountsState.loading}>{busy ? "Salvando…" : "Registrar transferência"}</button>
            </form>
          )}
        </div>
      </div>
    </AppShell>
  );
}

export default function NewTransactionPage() {
  return (
    <AuthGuard>
      <NewTransactionContent />
    </AuthGuard>
  );
}
