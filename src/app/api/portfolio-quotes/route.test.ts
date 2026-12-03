import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

afterEach(() => vi.unstubAllEnvs());

describe("GET /api/portfolio-quotes", () => {
  it("consulta brapi v2 no servidor e devolve cotação atualizada como atrasada", async () => {
    vi.stubEnv("NEXT_PUBLIC_FIREBASE_API_KEY", "");
    vi.stubEnv("BRAPI_API_KEY", "");
    const marketTime = new Date(Date.now() - 60_000).toISOString();
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{
      requestedSymbol: "PETR4", symbol: "PETR4", data: { shortName: "PETROBRAS PN",
        regularMarketPrice: 41.81, regularMarketChange: 0.02,
        regularMarketChangePercent: 0.05, regularMarketTime: marketTime },
    }] }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await GET(new Request("http://localhost/api/portfolio-quotes?symbols=PETR4"));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0]).toBe("https://brapi.dev/api/v2/stocks/quote?symbols=PETR4");
    expect(body.quotes[0]).toMatchObject({ ticker: "PETR4", price: 41.81, status: "delayed", updatedAt: marketTime });
  });
});
