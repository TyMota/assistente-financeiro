"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { BackButton, useGoBack } from "@/components/BackButton";
import { ErrorState, LoadingState } from "@/components/States";
import { TransactionForm } from "@/components/TransactionForm";
import { useAppData, useTransactionActions } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { correctedLine } from "@/lib/papiVoice";
import { getTransactionById, updateTransaction } from "@/lib/transactions";
import type { Transaction, TransactionInput } from "@/lib/types";

function EditTransactionContent() {
  const { user } = useAuth();
  const { notifyChange } = useAppData();
  const { remove } = useTransactionActions();
  const toast = useToast();
  const goBack = useGoBack();
  const { id } = useParams<{ id: string }>();
  const uid = user?.uid;

  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!uid || !id) return;
    setLoading(true);
    setError(null);
    try {
      const found = await getTransactionById(uid, id);
      setTransaction(found);
      if (!found) setError("Esse lançamento sumiu. Se não foi você que apagou, não fui eu.");
    } catch {
      setError("Não consegui abrir o lançamento.");
    } finally {
      setLoading(false);
    }
  }, [uid, id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleUpdate(input: TransactionInput) {
    if (!uid) return;
    await updateTransaction(uid, id, input);
    notifyChange();
    toast({ message: `Corrigido. ${correctedLine()}` });
    goBack();
  }

  return (
    <AppShell title="Editar lançamento">
      <div className="mx-auto max-w-xl">
        <BackButton />
        {loading ? (
          <LoadingState />
        ) : error || !transaction ? (
          <ErrorState message={error ?? "Lançamento não encontrado."} onRetry={load} />
        ) : (
          <div className="card p-5 sm:p-6">
            <TransactionForm
              key={transaction.id}
              initialData={transaction}
              onSubmit={handleUpdate}
              onDelete={async (scope) => {
                await remove(transaction, scope);
                goBack();
              }}
              submitLabel="Salvar mudanças"
            />
          </div>
        )}
      </div>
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
