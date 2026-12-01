"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { TransactionForm } from "@/components/TransactionForm";
import { useAuth } from "@/contexts/AuthContext";
import { createTransaction } from "@/lib/transactions";
import { TransactionInput } from "@/lib/types";

function NewTransactionContent() {
  const { user } = useAuth();
  const router = useRouter();

  async function handleCreate(input: TransactionInput) {
    if (!user) return;
    await createTransaction(user.uid, input);
    router.back();
  }

  return (
    <AppShell title="Novo lançamento" showAddButton={false}>
      <div className="mb-4">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-2 text-sm font-medium text-slate-600 active:bg-slate-200 dark:text-slate-300 dark:active:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Voltar</span>
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <TransactionForm
          onSubmit={handleCreate}
          submitLabel="Salvar lançamento"
        />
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
