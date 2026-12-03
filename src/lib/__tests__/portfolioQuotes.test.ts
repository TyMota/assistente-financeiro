import { describe, expect, it } from "vitest";
import { normalizePortfolioQuote } from "../portfolioQuotes";

describe("normalização das cotações", () => {
  it("aceita o formato v2 da brapi e preserva o horário do mercado", () => {
    const marketTime = new Date(Date.now() - 60_000).toISOString();
    expect(normalizePortfolioQuote("PETR4", { requestedSymbol: "PETR4", symbol: "PETR4", data: {
      longName: "Petroleo Brasileiro SA Pfd", regularMarketPrice: 41.81,
      regularMarketChange: 0.02, regularMarketChangePercent: 0.05,
      regularMarketTime: marketTime,
    } })).toEqual({ ticker: "PETR4", name: "Petroleo Brasileiro SA Pfd", price: 41.81,
      change: 0.02, changePercent: 0.05, updatedAt: marketTime, status: "delayed", changedTicker: false });
  });

  it("marca preço ou horário ausentes como indisponíveis", () => {
    expect(normalizePortfolioQuote("MXRF11", { symbol: "MXRF11", data: { regularMarketPrice: 10.4 } }))
      .toMatchObject({ price: 10.4, updatedAt: null, status: "unavailable" });
    expect(normalizePortfolioQuote("HGLG11", { symbol: "HGLG11", data: { regularMarketTime: "2026-12-01T12:00:00Z" } }))
      .toMatchObject({ price: null, status: "unavailable" });
  });

  it("não valida como atual uma cotação cuja atualização já passou da tolerância", () => {
    const oldTime = new Date(Date.now() - 36 * 60_000).toISOString();
    expect(normalizePortfolioQuote("PETR4", { symbol: "PETR4", data: { regularMarketPrice: 40,
      regularMarketTime: oldTime } })).toMatchObject({ price: 40, status: "unavailable" });
  });
});
