"use client";

import { useAppData } from "@/contexts/AppDataContext";
import { calculateAvailableBalance, calculateNetWorth } from "@/lib/finance";
import type { AccountTransfer, FinancialAccount, Transaction } from "@/lib/types";

export function AccountBalanceSummary({ accounts, transactions, transfers }: { accounts: FinancialAccount[]; transactions: Transaction[]; transfers: AccountTransfer[] }) {
  const { money } = useAppData();
  if (!accounts.length) return null;
  const available = calculateAvailableBalance(accounts, transactions, transfers);
  const wealth = calculateNetWorth(accounts, transactions, transfers);
  return (
    <section className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-5" aria-label="Resumo dos saldos das contas">
      <div><p className="text-xs text-ink-2">Dinheiro disponível</p><p className="text-xl font-bold tabular-nums">{money(available)}</p><p className="text-xs text-ink-2">Exclui contas do tipo Investimento.</p></div>
      <div><p className="text-xs text-ink-2">Patrimônio total</p><p className="text-xl font-bold tabular-nums">{money(wealth)}</p><p className="text-xs text-ink-2">Inclui os saldos das contas de investimento.</p></div>
    </section>
  );
}
