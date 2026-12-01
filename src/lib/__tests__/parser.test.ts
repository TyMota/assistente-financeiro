import { describe, expect, it } from "vitest";
import { maskCurrencyInput, parseCurrencyToCents } from "../format";
import { parseNaturalTransaction, splitTransactions } from "../naturalParser";

// Terça-feira
const TODAY = "2026-12-01";
const parse = (text: string) => parseNaturalTransaction(text, TODAY);

describe("parseCurrencyToCents", () => {
  it.each([
    ["3.000", 300_000],
    ["1.234,56", 123_456],
    ["1234,5", 123_450],
    ["45.90", 4_590],
    ["R$ 50", 5_000],
    ["1.250.000", 125_000_000],
  ])("%s", (raw, cents) => expect(parseCurrencyToCents(raw)).toBe(cents));

  it.each(["", "0", "abc", "1,234,56", "12.34,5", "-5"])("rejeita %j", (raw) =>
    expect(parseCurrencyToCents(raw)).toBeNull(),
  );

  it("mascara digitação", () => {
    expect(maskCurrencyInput("1")).toBe("0,01");
    expect(maskCurrencyInput("123456")).toBe("1.234,56");
    expect(maskCurrencyInput("abc")).toBe("");
  });
});

describe("valor", () => {
  it.each([
    ["Pastel 5", 500],
    ["Recebi 3.000 de salário", 300_000],
    ["mercado R$ 1.234,56", 123_456],
    ["2 pizzas 80", 8_000],
    ["2 pizzas por 80 reais", 8_000],
    ["celular 2 mil", 200_000],
    ["celular 2,5 mil", 250_000],
    ["notebook 4k", 400_000],
    ["luz 120 10/12", 12_000],
    ["10/12 luz 120", 12_000],
    ["pastel cinco reais", 500],
    ["um pastel cinco reais", 500],
    ["um pastel cinco reais e cinquenta centavos", 550],
    ["aluguel mil e duzentos", 120_000],
    ["carro dois mil e quinhentos reais", 250_000],
    ["99 22", 2_200],
    ["uber 99", 9_900],
    ["Tênis em 3x de 100", 30_000],
    ["tenis 300 em 3x", 30_000],
    ["um tênis", 0],
  ])("%s", (text, cents) => expect(parse(text).amountCents).toBe(cents));
});

describe("tipo e categoria", () => {
  it.each([
    ["casaco 200", "expense", "clothing"],
    ["blusa 50", "expense", "clothing"],
    ["barbearia 40", "expense", "other_expense"],
    ["presente 99", "expense", "other_expense"],
    ["99 22", "expense", "transport"],
    ["plano de saúde 400", "expense", "health"],
    ["conta de luz 120", "expense", "bills"],
    ["conta do restaurante 90", "expense", "food"],
    ["netflix 45", "expense", "leisure"],
    ["recebi 3.000 de salário", "income", "salary"],
    ["paguei o freelance do João 300", "expense", "other_expense"],
    ["freela do site 800", "income", "freelance"],
    ["caiu o salário 5000", "income", "salary"],
    ["passagens 60", "expense", "transport"],
  ])("%s", (text, type, category) => {
    const draft = parse(text);
    expect(draft.type).toBe(type);
    expect(draft.category).toBe(category);
  });
});

describe("data e status", () => {
  it.each([
    ["uber 22 ontem", "2026-11-30", "paid"],
    ["uber 22 anteontem", "2026-11-29", "paid"],
    ["luz 120 amanhã", "2026-12-02", "pending"],
    ["luz 120 vence dia 15", "2026-12-15", "pending"],
    ["mercado 80 dia 1", "2026-12-01", "paid"],
    ["mercado 80 na sexta", "2026-11-27", "paid"],
    ["aluguel 900 vence na sexta", "2026-12-04", "pending"],
    ["luz 120 31/02", "2026-12-01", "paid"],
    ["pizza 50 há 3 dias atrás", "2026-11-28", "paid"],
  ])("%s", (text, date, status) => {
    const draft = parse(text);
    expect(draft.date).toBe(date);
    expect(draft.status).toBe(status);
  });

  it("conta que vence em dia já passado vai para o mês seguinte", () => {
    const draft = parseNaturalTransaction("luz 120 vence dia 5", "2026-12-10");
    expect(draft.date).toBe("2027-01-05");
  });
});

describe("descrição", () => {
  it.each([
    ["Pastel 5", "Pastel"],
    ["Comprei um tênis por 250", "Tênis"],
    ["gastei 30 reais no almoço", "Almoço"],
    ["Recebi 3.000 de salário", "Salário"],
    ["Uber 22 ontem", "Uber"],
    ["tênis 300 em 3x mês que vem", "Tênis"],
    ["netflix 45 todo mês dia 10", "Netflix"],
    ["luz 120 vence dia 15", "Luz"],
    ["cafe com a Ana 18", "Cafe com a Ana"],
  ])("%s -> %s", (text, description) =>
    expect(parse(text).description).toBe(description),
  );
});

describe("parcelas e recorrência", () => {
  it("detecta parcelamento", () => {
    expect(parse("tênis 300 em 3x").installmentCount).toBe(3);
    expect(parse("sofá 1.200 parcelado em 10").installmentCount).toBe(10);
    expect(parse("tv 2400 em 12 vezes de 200").amountCents).toBe(240_000);
    expect(parse("tênis 300 em 3x mês que vem").startsNextMonth).toBe(true);
  });
  it("detecta todo mês", () => {
    const draft = parse("netflix 45 todo mês dia 10");
    expect(draft.isMonthly).toBe(true);
    expect(draft.date).toBe("2026-12-10");
    expect(draft.status).toBe("pending");
  });
});

describe("splitTransactions", () => {
  it("separa vários gastos", () => {
    expect(splitTransactions("pastel 5, uber 22 e mercado 130")).toEqual([
      "pastel 5",
      "uber 22",
      "mercado 130",
    ]);
  });
  it.each([
    "arroz e feijão 30",
    "tênis 300, em 3x",
    "tênis 300, primeira parcela mês que vem",
    "pastel 5,50",
    "cinco reais e 50 centavos",
    "luz 120, vence dia 15",
  ])("não separa %s", (text) => expect(splitTransactions(text)).toEqual([text]));
});
