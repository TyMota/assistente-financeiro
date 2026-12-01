"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { ErrorState, LoadingState } from "@/components/States";
import { TransactionForm } from "@/components/TransactionForm";
import { useAuth } from "@/contexts/AuthContext";
import {
  deleteTransaction,
  getTransactionById,
  updateTransaction,
} from "@/lib/transactions";
import { Transaction, TransactionInput } from "@/lib/types";

function EditTransactionContent() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTransaction = useCallback(async () => {
    if (!user || !id) return;
    setLoading(true);
    setError(null);
    try {
      const found = await getTransactionById(user.uid, id);
      if (!found) {
        setError("Lançamento não encontrado.");
      } else {
        setTransaction(found);
      }
    } catch {
      setError("Não foi possível carregar o lançamento.");
    } finally {
      setLoading(false);
    }
  }, [user, id]);

  useEffect(() => {
    void loadTransaction();
  }, [loadTransaction]);

  async function handleUpdate(input: TransactionInput) {
    if (!user || !id) return;
    await updateTransaction(user.uid, id, input);
    router.back();
  }

  async function handleDelete() {
    if (!user || !id) return;
    await deleteTransaction(user.uid, id);
    router.back();
  }

  return (
    <AppShell title="Editar lançamento" showAddButton={false}>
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

      {loading ? (
        <LoadingState label="Carregando lançamento..." />
      ) : error || !transaction ? (
        <ErrorState
          message={error ?? "Lançamento não encontrado."}
          onRetry={loadTransaction}
        />
      ) : (
        <div className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          <TransactionForm
            initialData={transaction}
            onSubmit={handleUpdate}
            onDelete={handleDelete}
            submitLabel="Atualizar lançamento"
          />
        </div>
      )}
    </AppShell>
  );
}

export default function EditTransactionPage() {
  return (
    <AuthGuard>
      <EditTransactionContent />
    </AuthGuard>
  );
}
