"use client";

import { useRouter } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { BackButton } from "@/components/BackButton";
import { TransactionForm, type TransactionPlan } from "@/components/TransactionForm";
import { useAppData } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { reactToTransaction } from "@/lib/papiVoice";
import { createRecurrence } from "@/lib/recurrences";
import { createInstallmentTransactions, createTransaction } from "@/lib/transactions";
import type { TransactionInput } from "@/lib/types";

function NewTransactionContent() {
  const { user } = useAuth();
  const { notifyChange } = useAppData();
  const toast = useToast();
  const router = useRouter();

  async function handleCreate(input: TransactionInput, plan: TransactionPlan) {
    if (!user) return;
    if (plan.kind === "installments") {
      await createInstallmentTransactions(user.uid, {
        description: input.description,
        totalCents: input.amountCents,
        category: input.category,
        accountId: input.accountId,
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

  return (
    <AppShell title="Novo lançamento">
      <div className="mx-auto max-w-xl">
        <BackButton />
        <div className="card p-5 sm:p-6">
          <TransactionForm onSubmit={handleCreate} submitLabel="Anote aí, Papi" />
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
