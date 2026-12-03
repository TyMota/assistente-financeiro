import { describe, expect, it } from "vitest";
import { calculatePosition, summarizePortfolio } from "../investments";
import { calculateAccountBalance, calculateAvailableBalance, calculateNetWorth } from "../finance";
import type { InvestmentAsset, InvestmentOperation, Transaction, FinancialAccount } from "../types";

const operations: InvestmentOperation[] = [
  { id: "b1", assetId: "a", ticker: "PETR4", type: "buy", quantity: 10, unitPriceCents: 3000, date: "2026-01-01", accountId: "cash", cashTransactionId: "t1" },
  { id: "b2", assetId: "a", ticker: "PETR4", type: "buy", quantity: 10, unitPriceCents: 4000, date: "2026-01-02", accountId: "cash", cashTransactionId: "t2" },
  { id: "s1", assetId: "a", ticker: "PETR4", type: "sell", quantity: 5, unitPriceCents: 5000, date: "2026-01-03", accountId: "cash", cashTransactionId: "t3" },
];

describe("carteira de investimentos", () => {
  it("calcula preço médio ponderado e lucro realizado após venda parcial", () => {
    expect(calculatePosition(operations, "a")).toEqual({ quantity: 15, costCents: 52500, averagePriceCents: 3500, realizedCents: 7500 });
  });
  it("calcula totais e resultado não realizado por ativo", () => {
    const assets: InvestmentAsset[] = [{ id: "a", ticker: "PETR4", name: "Petrobras", type: "stock", quantity: 15, averagePriceCents: 3500, acquiredAt: "2026-01-01", quotePriceCents: 4000, quoteStatus: "delayed", quoteUpdatedAt: new Date().toISOString() }];
    expect(summarizePortfolio(assets)).toMatchObject({ investedCents: 52500, currentCents: 60000, rows: [{ profitCents: 7500 }] });
  });
  it("não usa a última cotação armazenada como valor atual quando a atualização falha", () => {
    const assets: InvestmentAsset[] = [{ id: "a", ticker: "PETR4", name: "Petrobras", type: "stock", quantity: 15, averagePriceCents: 3500, acquiredAt: "2026-01-01", quotePriceCents: 4000, quoteUpdatedAt: "2026-01-02T12:00:00.000Z", quoteStatus: "unavailable" }];
    expect(summarizePortfolio(assets)).toMatchObject({ pricedAssets: 0, currentCents: 0, rows: [{ currentCents: null, profitCents: null }] });
  });
  it("debita compra do caixa sem contar em despesas e inclui posições no patrimônio", () => {
    const accounts: FinancialAccount[] = [{ id: "cash", name: "Conta", type: "checking", icon: "Wallet", initialBalanceCents: 100000, isDefault: true }];
    const tx: Transaction[] = [{ id: "buy", description: "Compra PETR4", amountCents: 30000, type: "expense", category: "investment", date: "2026-01-01", status: "paid", accountId: "cash", investmentCashImpact: true }];
    expect(calculateAccountBalance(accounts[0], tx)).toBe(70000);
    expect(calculateAvailableBalance(accounts, tx)).toBe(70000);
    expect(calculateNetWorth(accounts, tx, [], 40000)).toBe(110000);
  });
});
