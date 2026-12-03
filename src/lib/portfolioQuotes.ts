export type ProviderQuote = { requestedSymbol?: string; symbol?: string; changed?: boolean; data?: Record<string, unknown> };
export type PortfolioQuote = {
  ticker: string; name: string; price: number | null; change: number; changePercent: number;
  updatedAt: string | null; status: "delayed" | "unavailable"; changedTicker: boolean;
};

export function isPortfolioQuoteFresh(updatedAt: string | undefined, now = Date.now()): boolean {
  if (!updatedAt) return false;
  const age = now - Date.parse(updatedAt);
  return Number.isFinite(age) && age >= -5 * 60_000 && age <= 35 * 60_000;
}

/** Normaliza a resposta brapi sem converter ausência de preço em uma cotação válida. */
export function normalizePortfolioQuote(requested: string, result?: ProviderQuote): PortfolioQuote {
  const data = result?.data ?? (result as Record<string, unknown> | undefined) ?? {};
  const rawPrice = Number(data.regularMarketPrice);
  const price = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;
  const rawTime = data.regularMarketTime;
  const updatedAt = typeof rawTime === "string" && Number.isFinite(Date.parse(rawTime)) ? rawTime : null;
  const change = Number(data.regularMarketChange);
  const changePercent = Number(data.regularMarketChangePercent);
  return {
    ticker: requested,
    name: String(data.longName ?? data.shortName ?? result?.symbol ?? requested),
    price,
    change: Number.isFinite(change) ? change : 0,
    changePercent: Number.isFinite(changePercent) ? changePercent : 0,
    updatedAt,
    status: price !== null && isPortfolioQuoteFresh(updatedAt ?? undefined) ? "delayed" : "unavailable",
    changedTicker: result?.changed === true,
  };
}
