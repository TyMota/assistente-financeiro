import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  INITIAL_CONVERSATION,
  processAssistantMessage,
  type ConversationState,
} from "../conversationEngine";
import { getSettings } from "../settings";
import { listRecurrences, updateRecurrence } from "../recurrences";
import { getStore } from "../store";
import {
  deleteTransaction,
  listAllTransactions,
  listTransactionsBetweenMonths,
  restoreTransactions,
} from "../transactions";

const UID = "local";
let state: ConversationState;

async function say(rawText: string) {
  const result = await processAssistantMessage({ uid: UID, rawText, state });
  state = result.nextState;
  return result.reply.replace(/ /g, " ");
}
const all = () => listAllTransactions(UID);

beforeEach(async () => {
  const map = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
      removeItem: (k: string) => void map.delete(k),
    },
  });
  vi.useFakeTimers({ now: new Date(2026, 11, 10, 12), toFake: ["Date"] });
  await getStore().saveAccount(UID, { id: "test-account", name: "Conta de teste", icon: "Wallet", initialBalanceCents: 10_000_000, type: "checking", isDefault: true });
  state = INITIAL_CONVERSATION;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("lançar", () => {
  it("salva e corrige valor e categoria", async () => {
    expect(await say("Pastel 5")).toContain("R$ 5,00");
    await say("na verdade foi 1.250,90");
    await say("muda para lazer");
    expect(await all()).toMatchObject([{ amountCents: 125_090, category: "leisure" }]);
  });

  it("vários de uma vez e desfaz tudo", async () => {
    expect(await say("pastel 5, uber 22 e mercado 130")).toContain("R$ 157,00");
    expect(await all()).toHaveLength(3);
    await say("desfaz");
    expect(await all()).toHaveLength(0);
  });

  it("pergunta o valor e completa a frase", async () => {
    expect(await say("comprei um tênis")).toContain("quanto foi");
    await say("80");
    expect(await all()).toMatchObject([{ amountCents: 8000, category: "clothing" }]);
  });

  it("apaga e restaura com desfaz", async () => {
    await say("Pastel 5");
    await say("apaga");
    expect(await all()).toHaveLength(0);
    await say("desfaz");
    expect(await all()).toHaveLength(1);
  });
});

describe("parcelas", () => {
  it("pergunta, parcela e desfaz para a compra à vista", async () => {
    expect(await say("tênis 300")).toContain("à vista ou parcelou");
    await say("3x");
    expect((await all()).map((t) => t.amountCents)).toEqual([10_000, 10_000, 10_000]);
    await say("desfaz");
    expect(await all()).toMatchObject([{ amountCents: 30_000 }]);
  });

  it("muda o total sem perder o início no mês seguinte", async () => {
    await say("tênis 300 em 3x mês que vem");
    await say("foi 600");
    await say("a compra toda");
    const list = await all();
    expect(list).toHaveLength(3);
    expect(list.map((t) => t.date).sort()[0]).toBe("2027-01-10");
    expect(list.every((t) => t.amountCents === 20_000)).toBe(true);
  });

  it("'deixa quieto' não apaga nem vira lançamento", async () => {
    await say("tênis 300 em 3x");
    await say("apaga");
    await say("deixa quieto");
    expect(await all()).toHaveLength(3);
  });
});

describe("contas a pagar", () => {
  it("'paguei a luz' dá baixa em vez de duplicar", async () => {
    await say("luz 120 vence dia 15");
    await say("paguei a luz");
    expect(await all()).toMatchObject([{ status: "paid", amountCents: 12_000 }]);
  });

  it("valor diferente: pergunta se é a mesma conta", async () => {
    await say("luz 120 vence dia 15");
    expect(await say("paguei a luz 135")).toContain("É essa");
    await say("É essa");
    expect(await all()).toMatchObject([{ status: "paid", amountCents: 13_500 }]);
    await say("desfaz");
    expect(await all()).toMatchObject([{ status: "pending", amountCents: 12_000 }]);
  });

  it("'é outra' lança separado", async () => {
    await say("luz 120 vence dia 15");
    await say("paguei a luz 135");
    await say("É outra");
    expect(await all()).toHaveLength(2);
  });
});

describe("tetos e perguntas", () => {
  it("define teto e avisa quando estoura", async () => {
    await say("teto de alimentação 100");
    expect((await getSettings(UID)).budgets).toEqual({ food: 10_000 });
    expect(await say("mercado 90")).toContain("90% do teto");
    expect(await say("pizza 30")).toContain("passou do teto");
    await say("tira o teto de alimentação");
    expect((await getSettings(UID)).budgets).toEqual({});
  });

  it("responde com números exatos", async () => {
    await say("recebi 3.000 de salário");
    await say("mercado 100");
    await say("luz 200 vence dia 20");
    expect(await say("quanto gastei com comida?")).toContain("R$ 100,00");
    expect(await say("qual meu saldo?")).toContain("R$ 2.900,00");
    // (3000 - 100 - 200) / 22 dias restantes
    expect(await say("quanto posso gastar?")).toContain("R$ 122,72");
    expect(await say("o que vence essa semana?")).toContain("Nada atrasado");
    expect(await say("o que vence?")).toContain("Luz: R$ 200,00");
    expect(await all()).toHaveLength(3);
  });
});

describe("todo mês", () => {
  it("gera os meses seguintes, sem recriar o que foi apagado", async () => {
    await say("netflix 45 todo mês dia 15");
    const months = () => listTransactionsBetweenMonths(UID, "2026-12", "2027-02");
    expect(await months()).toHaveLength(3);
    const [last] = await months();
    const removed = await deleteTransaction(UID, last.id);
    expect(await months()).toHaveLength(2);
    await restoreTransactions(UID, removed);
    expect(await months()).toHaveLength(3);
  });

  it("pausar some com o futuro pendente; mudar o valor só afeta o futuro", async () => {
    await say("academia 90 todo mês dia 15");
    await say("paguei a academia");
    const months = () => listTransactionsBetweenMonths(UID, "2026-12", "2027-01");
    await months();
    const [rec] = await listRecurrences(UID);
    await updateRecurrence(UID, { ...rec, amountCents: 10_000 });
    expect((await months()).map((t) => t.amountCents).sort()).toEqual([10_000, 9_000]);
    await updateRecurrence(UID, { ...rec, active: false });
    expect(await months()).toHaveLength(1);
  });

  it("desfaz remove o modelo e a ocorrência", async () => {
    await say("netflix 45 todo mês");
    await say("desfaz");
    expect(await listRecurrences(UID)).toHaveLength(0);
    expect(await all()).toHaveLength(0);
  });
});

describe("implicância", () => {
  it("conta o gasto repetido no mês, sem misturar com outros", async () => {
    await say("ifood 30");
    await say("mercado 30");
    await say("ifood 40");
    expect(await say("ifood 50")).toMatch(/3.*Ifood|Ifood.*3 vezes/);
  });
});
