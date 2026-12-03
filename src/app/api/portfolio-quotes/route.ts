import { NextResponse } from "next/server";
import { normalizePortfolioQuote, type PortfolioQuote, type ProviderQuote } from "@/lib/portfolioQuotes";

export const dynamic = "force-dynamic";
const cache = new Map<string, { expires: number; data: unknown }>();
const fail = (status: number, message: string) => NextResponse.json({ message }, { status });

async function isAllowed(request: Request): Promise<boolean> {
  const firebaseKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  if (!firebaseKey) return process.env.NODE_ENV !== "production";
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return false;
  try {
    const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseKey)}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }), cache: "no-store", signal: AbortSignal.timeout(8_000),
    });
    return response.ok;
  } catch { return false; }
}


export async function GET(request: Request) {
  if (!(await isAllowed(request))) return fail(401, "Entre na conta para consultar ativos.");
  const symbols = [...new Set((new URL(request.url).searchParams.get("symbols") ?? "").toUpperCase().split(",").map((value) => value.trim()).filter(Boolean))];
  const token = process.env.BRAPI_API_KEY?.trim();
  if (!symbols.length || symbols.length > 10 || symbols.some((value) => !/^[A-Z0-9]{4,8}$/.test(value))) return fail(400, "Informe de 1 a 10 tickers B3 válidos.");
  if (!token && symbols.some((symbol) => !["PETR4", "VALE3", "MGLU3", "ITUB4", "MXRF11", "HGLG11"].includes(symbol))) return fail(503, "Configure BRAPI_API_KEY no servidor para consultar este ticker.");
  try {
    // Cache per ticker for 30 minutes and use one-symbol calls, which work on the free plan too.
    const results: PortfolioQuote[] = [];
    for (const symbol of symbols) {
      const cached = cache.get(symbol);
      if (cached && cached.expires > Date.now()) {
        const payload = cached.data as { quote: PortfolioQuote };
        results.push(payload.quote);
        continue;
      }
      const url = `https://brapi.dev/api/v2/stocks/quote?symbols=${encodeURIComponent(symbol)}`;
      const response = await fetch(url, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(8_000), cache: "no-store",
      });
      if (!response.ok) {
        if (response.status === 400 || response.status === 404) {
          const quote = normalizePortfolioQuote(symbol);
          results.push(quote);
          cache.set(symbol, { expires: Date.now() + 60_000, data: { quote } });
          continue;
        }
        return fail(response.status === 429 ? 429 : response.status === 503 ? 503 : 502,
          response.status === 429 ? "Limite ou concorrência do provedor atingida. Tente novamente mais tarde."
            : response.status === 503 ? "Cotação indisponível para um ou mais ativos."
              : "O provedor de cotações está indisponível.");
      }
      const body = await response.json() as { results?: ProviderQuote[] };
      const result = body.results?.find((item) => (item.requestedSymbol ?? item.symbol)?.toUpperCase() === symbol);
      const quote = normalizePortfolioQuote(symbol, result);
      results.push(quote);
      cache.set(symbol, { expires: Date.now() + (quote.status === "delayed" ? 30 : 1) * 60_000, data: { quote } });
    }
    const payload = { provider: "brapi.dev", marketData: "delayed", quotes: results, fetchedAt: new Date().toISOString() };
    return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch { return fail(502, "Não consegui consultar cotações agora."); }
}
