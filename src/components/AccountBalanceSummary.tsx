"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAppData } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { calculateAvailableBalance, calculateNetWorth } from "@/lib/finance";
import { getStore } from "@/lib/store";
import { isPortfolioQuoteFresh } from "@/lib/portfolioQuotes";
import type { AccountTransfer, FinancialAccount, Transaction } from "@/lib/types";

export function AccountBalanceSummary({ accounts, transactions, transfers }: { accounts: FinancialAccount[]; transactions: Transaction[]; transfers: AccountTransfer[] }) {
  const { money } = useAppData(); const { user } = useAuth(); const [portfolio, setPortfolio] = useState(0); const [unpriced, setUnpriced] = useState(0);
  useEffect(() => {
    let stale = false;
    if (user) void getStore().listInvestmentAssets(user.uid).then((assets) => {
      if (!stale) { setPortfolio(assets.reduce((sum, asset) => sum + (asset.quoteStatus === "delayed" && isPortfolioQuoteFresh(asset.quoteUpdatedAt) ? Math.round(asset.quantity * (asset.quotePriceCents ?? 0)) : 0), 0)); setUnpriced(assets.filter((asset) => asset.quantity > 0 && (asset.quotePriceCents == null || asset.quoteStatus !== "delayed" || !isPortfolioQuoteFresh(asset.quoteUpdatedAt))).length); }
    });
    return () => { stale = true; };
  }, [user, transactions]);
  if (!accounts.length) return null;
  const available = calculateAvailableBalance(accounts, transactions, transfers);
  const wealth = calculateNetWorth(accounts, transactions, transfers, portfolio);
  return (
    <section className="card grid gap-4 p-4 sm:grid-cols-2 sm:p-5" aria-label="Resumo dos saldos das contas">
      <div><p className="text-xs text-ink-2">Dinheiro disponível</p><p className="text-xl font-bold tabular-nums">{money(available)}</p><p className="text-xs text-ink-2">Exclui contas do tipo Investimento.</p></div>
      <div><p className="text-xs text-ink-2">Patrimônio total{unpriced?" (parcial)":""}</p><p className="text-xl font-bold tabular-nums">{money(wealth)}</p><p className="text-xs text-ink-2">Inclui saldos das contas e posições cotadas da <Link className="underline" href="/carteira">carteira</Link>.</p></div>
    </section>
  );
}
