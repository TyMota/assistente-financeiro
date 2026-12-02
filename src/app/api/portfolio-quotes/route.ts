import { NextResponse } from "next/server";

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
      body: JSON.stringify({ idToken: token }), cache: "no-store",
    });
    return response.ok;
  } catch { return false; }
}

export async function GET(request: Request) {
  if (!(await isAllowed(request))) return fail(401, "Entre na conta para consultar ativos.");
  const symbols = [...new Set((new URL(request.url).searchParams.get("symbols") ?? "")
    .toUpperCase().split(",").map((value) => value.trim()).filter(Boolean))];
  const token = process.env.BRAPI_API_KEY?.trim();
  if (!symbols.length || symbols.length > 10 || symbols.some((value) => !/^[A-Z0-9]{4,8}$/.test(value))) {
    return fail(400, "Informe de 1 a 10 tickers B3 válidos.");
  }
  if (!token && symbols.some((symbol) => !["PETR4", "VALE3", "MGLU3", "ITUB4", "MXRF11", "HGLG11"].includes(symbol))) {
    return fail(503, "Configure BRAPI_API_KEY no servidor para consultar este ticker.");
  }
  const key = symbols.sort().join(",");
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return NextResponse.json(cached.data, { headers: { "Cache-Control": "private, max-age=60" } });
  try {
    const requestGroups = token ? [key] : symbols;
    const resultItems: Array<{ symbol?: string; requestedSymbol?: string; changed?: boolean; data?: Record<string, unknown> }> = [];
    for (const group of requestGroups) {
      const response = await fetch(`https://brapi.dev/api/quote/${encodeURIComponent(group)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: AbortSignal.timeout(8_000), cache: "no-store",
      });
      if (!response.ok) return fail(response.status === 429 ? 429 : 502,
        response.status === 429 ? "Limite do provedor atingido. Tente novamente mais tarde." : "O provedor de cotações está indisponível.");
      const body = await response.json() as { results?: typeof resultItems };
      resultItems.push(...(body.results ?? []));
    }
    const quotes = resultItems.map((result) => {
      const data: Record<string, unknown> = result.data ?? result as Record<string, unknown>;
      const price = Number(data.regularMarketPrice);
      const time = typeof data.regularMarketTime === "string" ? data.regularMarketTime : null;
      return { ticker: result.requestedSymbol ?? result.symbol ?? "", name: String(data.longName ?? data.shortName ?? result.symbol ?? ""),
        price: Number.isFinite(price) && price > 0 ? price : null, change: Number(data.regularMarketChange),
        changePercent: Number(data.regularMarketChangePercent), updatedAt: time, status: time ? "delayed" : "unavailable", changedTicker: result.changed === true };
    });
    const payload = { provider: "brapi.dev", quotes, fetchedAt: new Date().toISOString() };
    cache.set(key, { expires: Date.now() + 60_000, data: payload });
    return NextResponse.json(payload, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch { return fail(502, "Não consegui consultar cotações agora."); }
}
