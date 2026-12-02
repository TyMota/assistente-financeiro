"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { formatCurrencyFromCents } from "@/lib/format";
import { getSettings } from "@/lib/settings";
import {
  deleteTransaction,
  listTransactionsBetweenMonths,
  restoreTransactions,
  toggleTransactionStatus,
  type DeleteScope,
} from "@/lib/transactions";
import { listRecurrences } from "@/lib/recurrences";
import type { AccountTransfer, CreditCard, Recurrence, Transaction, UserSettings } from "@/lib/types";
import { paidLine } from "@/lib/papiVoice";
import { listCategories } from "@/lib/categories";
import { setCategoryRegistry } from "@/lib/types";
import { setAccountTypeRegistry, type AccountTypeOption, type FinancialAccount } from "@/lib/types";
import { listAccounts, listAccountTransfers } from "@/lib/financialAccounts";
import { listCreditCards } from "@/lib/creditCards";
import { listAllTransactions } from "@/lib/transactions";
import { listAccountTypes } from "@/lib/accountTypes";

interface AppDataValue {
  /** Muda a cada gravação: quem lê dados recarrega */
  version: number;
  notifyChange: () => void;
  hideValues: boolean;
  toggleHideValues: () => void;
  /** Formata dinheiro respeitando o "olhinho" */
  money: (cents: number) => string;
}

const AppDataContext = createContext<AppDataValue | null>(null);
const HIDE_KEY = "papi-hide-values";

export function AppDataProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [version, setVersion] = useState(0);
  const [, setCategoriesVersion] = useState(0);
  const [hideValues, setHideValues] = useState(false);

  useEffect(() => {
    try {
      setHideValues(window.localStorage.getItem(HIDE_KEY) === "1");
    } catch {
      // Sem armazenamento: só não lembra a preferência
    }
  }, []);

  useEffect(() => {
    let stale = false;
    if (!user) { setCategoryRegistry(null); setAccountTypeRegistry(null); return; }
    void Promise.all([listCategories(user.uid), listAccountTypes(user.uid)]).then(([categories, types]) => {
      if (!stale) { setCategoryRegistry(categories); setAccountTypeRegistry(types); setCategoriesVersion((v) => v + 1); }
    }).catch((error) => console.error("[papi] categorias e tipos de conta", error));
    return () => { stale = true; };
  }, [user, version]);

  const notifyChange = useCallback(() => setVersion((v) => v + 1), []);

  const toggleHideValues = useCallback(() => {
    setHideValues((current) => {
      try {
        window.localStorage.setItem(HIDE_KEY, current ? "0" : "1");
      } catch {
        // idem
      }
      return !current;
    });
  }, []);

  const value = useMemo<AppDataValue>(
    () => ({
      version,
      notifyChange,
      hideValues,
      toggleHideValues,
      money: (cents) => (hideValues ? "R$ •••••" : formatCurrencyFromCents(cents)),
    }),
    [version, notifyChange, hideValues, toggleHideValues],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error("useAppData deve ser usado dentro de AppDataProvider.");
  return ctx;
}

interface LoadState<T> {
  data: T | null;
  /** Primeira carga (sem dados para mostrar) */
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Carrega e recarrega em silêncio quando os dados mudam. Respostas fora de
 * ordem são descartadas (trocar de mês rápido não mistura meses).
 */
function useLoad<T>(
  resource: string,
  load: (uid: string) => Promise<T>,
  errorMessage: string,
): LoadState<T> {
  const { user } = useAuth();
  const { version } = useAppData();
  const uid = user?.uid;
  // O uid entra na chave: trocar de conta nunca mostra dados da anterior
  const key = `${uid}:${resource}`;
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({
    key: "",
    data: null,
    error: null,
  });
  const [attempt, setAttempt] = useState(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    if (!uid) return;
    let stale = false;
    loadRef
      .current(uid)
      .then((data) => {
        if (!stale) setState({ key, data, error: null });
      })
      .catch((error: unknown) => {
        console.error("[papi]", error);
        if (!stale) setState({ key, data: null, error: errorMessage });
      });
    return () => {
      stale = true;
    };
  }, [uid, key, version, attempt, errorMessage]);

  const current = state.key === key;
  return {
    data: current ? state.data : null,
    loading: !current,
    error: current ? state.error : null,
    reload: () => {
      setState((s) => ({ ...s, key: "" }));
      setAttempt((a) => a + 1);
    },
  };
}

export function useTransactions(fromMonth: string, toMonth: string) {
  return useLoad(
    `${fromMonth}:${toMonth}`,
    (uid) => listTransactionsBetweenMonths(uid, fromMonth, toMonth),
    "Não consegui carregar seus lançamentos. Confira a internet e tente de novo.",
  );
}

export function useSettings(): LoadState<UserSettings> {
  return useLoad("settings", getSettings, "Não consegui carregar seus orçamentos.");
}

export function useRecurrences(): LoadState<Recurrence[]> {
  return useLoad("recurrences", listRecurrences, "Não consegui carregar o que repete todo mês.");
}

export function useAccounts(): LoadState<FinancialAccount[]> {
  return useLoad("accounts", listAccounts, "Não consegui carregar suas contas.");
}

export function useAccountTypes(): LoadState<AccountTypeOption[]> {
  return useLoad("account-types", listAccountTypes, "Não consegui carregar os tipos de conta.");
}

export function useAccountTransfers(): LoadState<AccountTransfer[]> {
  return useLoad("account-transfers", listAccountTransfers, "Não consegui carregar suas transferências.");
}

export function useCreditCards(): LoadState<CreditCard[]> {
  return useLoad("credit-cards", listCreditCards, "Não consegui carregar seus cartões.");
}

export function useAllTransactions(): LoadState<Transaction[]> {
  return useLoad("all-transactions", listAllTransactions, "Não consegui carregar suas movimentações.");
}

/** Ações de um lançamento na lista, com aviso e "desfazer". */
export function useTransactionActions() {
  const { user } = useAuth();
  const { notifyChange } = useAppData();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const uid = user?.uid;

  async function run(id: string, action: () => Promise<void>) {
    setBusyId(id);
    try {
      await action();
      notifyChange();
    } catch (error) {
      toast({
        tone: "error",
        message: error instanceof Error ? error.message : "Não deu certo. Tente de novo.",
      });
    } finally {
      setBusyId(null);
    }
  }

  const toggleStatus = (tx: Transaction) =>
    uid
      ? run(tx.id, async () => {
          const next = tx.status === "paid" ? "pending" : "paid";
          await toggleTransactionStatus(uid, tx.id, next);
          toast({
            message:
              next === "paid"
                ? `${tx.description}: ${tx.type === "income" ? "recebido. Segure firme." : `pago. ${paidLine()}`}`
                : `${tx.description} voltou a ficar pendente.`,
            action: {
              label: "Desfazer",
              run: () =>
                run(tx.id, () => toggleTransactionStatus(uid, tx.id, tx.status)),
            },
          });
        })
      : Promise.resolve();

  const remove = (tx: Transaction, scope: DeleteScope = "one") =>
    uid
      ? run(tx.id, async () => {
          const removed = await deleteTransaction(uid, tx.id, scope);
          toast({
            message:
              removed.length > 1
                ? `${removed.length} parcelas foram pro além.`
                : `${tx.description} foi pro além.`,
            action: {
              label: "Desfazer",
              run: () => run(tx.id, () => restoreTransactions(uid, removed)),
            },
          });
        })
      : Promise.resolve();

  return { busyId, toggleStatus, remove };
}
