import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeText } from "../format";
import { reactToTransaction } from "../papiVoice";

/** Baiano de novela: o dono do produto vetou. */
const CARICATURE =
  /\b(meu rei|o pai o|oxente|painho|mainha|arretad[oa]|dende|axe|acaraje|berimbau|vatapa|preguica)\b/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "__tests__" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("voz do Papi", () => {
  it("não usa caricatura de baiano em nenhuma tela", () => {
    const root = path.resolve(import.meta.dirname, "../..");
    const hits = sourceFiles(root).flatMap((file) => {
      const text = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const match = normalizeText(text).match(CARICATURE);
      return match ? [`${path.relative(root, file)}: ${match[0]}`] : [];
    });
    expect(hits).toEqual([]);
  });

  it("não faz piada com saúde, nem cara nem repetida", () => {
    const lines = new Set(
      Array.from({ length: 40 }, () =>
        reactToTransaction(
          { type: "expense", category: "health", amountCents: 900_000, description: "Remédio" },
          { timesThisMonth: 9 },
        ),
      ),
    );
    expect([...lines].sort()).toEqual([
      "Isso aí não se discute. Se cuide, viu?",
      "Saúde primeiro. O resto a gente desenrola.",
    ]);
  });

  it("pega no pé da repetição com o número certo, a partir da terceira", () => {
    const tx = { type: "expense", category: "food", amountCents: 500, description: "Ifood" } as const;
    expect(reactToTransaction(tx, { timesThisMonth: 2 })).not.toContain("Ifood");
    expect(reactToTransaction(tx, { timesThisMonth: 4 })).toMatch(/4.*Ifood|Ifood.*4/);
  });
});
