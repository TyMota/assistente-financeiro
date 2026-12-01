import { getTodayDateString, parseCurrencyToCents } from "./format";
import {
  CATEGORIES,
  TransactionInput,
  TransactionStatus,
  TransactionType,
} from "./types";

export interface ParsedTransactionDraft extends TransactionInput {
  confidence: "high" | "medium" | "low";
  transcript?: string;
  matchedKeyword?: string;
  /** Quantidade de parcelas detectada na frase (ex: "em 3x" -> 3) */
  installmentCount?: number;
  /** Se o usuário indicou que a 1ª parcela começa no próximo mês */
  startsNextMonth?: boolean;
  /** True quando parece uma compra de bem/serviço (elegível para perguntar parcelamento > R$ 100) */
  isPurchaseLike?: boolean;
}

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

const INCOME_KEYWORDS = [
  "recebi",
  "ganhei",
  "entrou",
  "salario",
  "pagamento recebido",
  "freelance",
  "freela",
  "venda",
  "vendi",
  "reembolso",
  "rendimento",
  "dividendo",
  "bonus",
  "comissao",
  "pix recebido",
  "deposito",
];

const EXPENSE_CATEGORY_RULES: Array<{
  category: string;
  keywords: string[];
}> = [
  {
    category: "food",
    keywords: [
      "mercado",
      "supermercado",
      "hortifruti",
      "acougue",
      "padaria",
      "almoco",
      "janta",
      "jantar",
      "cafe",
      "lanche",
      "restaurante",
      "ifood",
      "delivery",
      "pizza",
      "hamburguer",
      "comida",
      "bebida",
      "feira",
      "pastel",
      "coxinha",
      "sorvete",
      "doce",
      "supermercado",
    ],
  },
  {
    category: "clothing",
    keywords: [
      "tenis",
      "roupa",
      "camisa",
      "camiseta",
      "calca",
      "sapato",
      "sandalia",
      "vestido",
      "blusa",
      "jaqueta",
      "casaco",
      "meia",
      "cueca",
      "calcado",
      "vestuario",
      "bermuda",
      "short",
    ],
  },
  {
    category: "transport",
    keywords: [
      "uber",
      "99",
      "taxi",
      "onibus",
      "metro",
      "passagem",
      "gasolina",
      "etanol",
      "combustivel",
      "posto",
      "estacionamento",
      "pedagio",
      "oficina",
      "mecanico",
      "carro",
      "moto",
    ],
  },
  {
    category: "housing",
    keywords: [
      "aluguel",
      "condominio",
      "iptu",
      "casa",
      "apartamento",
      "reforma",
      "manutencao",
      "moveis",
      "limpeza",
    ],
  },
  {
    category: "bills",
    keywords: [
      "luz",
      "energia",
      "agua",
      "internet",
      "wifi",
      "celular",
      "telefone",
      "gas",
      "fatura",
      "boleto",
      "conta",
      "assinatura",
      "plano",
    ],
  },
  {
    category: "health",
    keywords: [
      "farmacia",
      "remedio",
      "medicamento",
      "medico",
      "consulta",
      "exame",
      "dentista",
      "hospital",
      "psicologo",
      "terapia",
      "academia",
      "saude",
    ],
  },
  {
    category: "leisure",
    keywords: [
      "cinema",
      "teatro",
      "show",
      "viagem",
      "hotel",
      "bar",
      "cerveja",
      "festa",
      "jogo",
      "netflix",
      "spotify",
      "streaming",
      "lazer",
      "passeio",
    ],
  },
  {
    category: "education",
    keywords: [
      "curso",
      "faculdade",
      "escola",
      "livro",
      "apostila",
      "mensalidade",
      "aula",
      "treinamento",
      "educacao",
    ],
  },
];

const INCOME_CATEGORY_RULES: Array<{
  category: string;
  keywords: string[];
}> = [
  {
    category: "salary",
    keywords: ["salario", "holerite", "adiantamento", "decimo terceiro", "13o"],
  },
  {
    category: "freelance",
    keywords: ["freelance", "freela", "projeto", "servico", "consultoria", "bico"],
  },
  {
    category: "investments",
    keywords: ["dividendo", "rendimento", "juros", "cdb", "tesouro", "acao", "fii"],
  },
];

function shiftDays(baseDateStr: string, deltaDays: number): string {
  const [y, m, d] = baseDateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d + deltaDays);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function extractDate(normalized: string): { date: string; matched?: string } {
  const today = getTodayDateString();
  if (normalized.includes("anteontem")) {
    return { date: shiftDays(today, -2), matched: "anteontem" };
  }
  if (normalized.includes("ontem")) {
    return { date: shiftDays(today, -1), matched: "ontem" };
  }
  if (normalized.includes("amanha")) {
    return { date: shiftDays(today, 1), matched: "amanha" };
  }

  const fullDateMatch = normalized.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (fullDateMatch) {
    const day = Number(fullDateMatch[1]);
    const month = Number(fullDateMatch[2]);
    const rawYear = fullDateMatch[3];
    const currentYear = new Date().getFullYear();
    const year = rawYear
      ? rawYear.length === 2
        ? 2000 + Number(rawYear)
        : Number(rawYear)
      : currentYear;

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return {
        date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
        matched: fullDateMatch[0],
      };
    }
  }

  return { date: today };
}

const NUMBER_WORDS: Record<string, number> = {
  zero: 0,
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  catorze: 14,
  quinze: 15,
  dezesseis: 16,
  dezessete: 17,
  dezoito: 18,
  dezenove: 19,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
  duzentos: 200,
  trezentos: 300,
  quatrocentos: 400,
  quinhentos: 500,
  seiscentos: 600,
  setecentos: 700,
  oitocentos: 800,
  novecentos: 900,
  mil: 1000,
};

function extractSpokenAmountCents(normalized: string): number {
  const tokens = normalized.split(/\s+/);
  let total = 0;
  let found = false;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i].replace(/[^a-z0-9]/g, "");
    if (token === "mil" && total > 0) {
      total *= 1000;
      found = true;
      continue;
    }
    if (token in NUMBER_WORDS) {
      total += NUMBER_WORDS[token];
      found = true;
    } else if (found && token !== "e") {
      break;
    }
  }

  return found && total > 0 ? total * 100 : 0;
}

function extractAmountCents(raw: string, normalized: string): {
  amountCents: number;
  matchedText?: string;
} {
  // Procura padrões como "R$ 1.234,56", "45,90", "45.90", "45 reais", "120"
  const currencyRegex =
    /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+(?:[.,]\d{1,2})?)\s*(?:reais|real|conto|r\$)?/i;
  const match = raw.match(currencyRegex);
  if (match) {
    const parsed = parseCurrencyToCents(match[1]);
    if (parsed && parsed > 0) {
      return {
        amountCents: parsed,
        matchedText: match[0],
      };
    }
  }

  const spokenCents = extractSpokenAmountCents(normalized);
  return { amountCents: spokenCents };
}

function detectCategory(
  normalized: string,
  type: TransactionType,
): { category: string; matchedKeyword?: string } {
  const rules = type === "income" ? INCOME_CATEGORY_RULES : EXPENSE_CATEGORY_RULES;

  for (const rule of rules) {
    for (const kw of rule.keywords) {
      if (normalized.includes(kw)) {
        return { category: rule.category, matchedKeyword: kw };
      }
    }
  }

  return {
    category: type === "income" ? "other_income" : "other_expense",
  };
}

const NON_PURCHASE_KEYWORDS = [
  "aluguel",
  "condominio",
  "iptu",
  "luz",
  "energia",
  "agua",
  "internet",
  "telefone",
  "celular",
  "boleto",
  "fatura",
  "transferencia",
  "transferi",
  "pix",
  "mensalidade",
  "imposto",
  "taxa",
  "salario",
];

/** Divide totalCents em `count` parcelas, ajustando centavos na última parcela. */
export function splitInstallments(totalCents: number, count: number): number[] {
  if (count <= 1) return [totalCents];
  const base = Math.floor(totalCents / count);
  const remainder = totalCents - base * count;
  const parts = Array.from({ length: count }, () => base);
  parts[count - 1] += remainder;
  return parts;
}

/** Soma `monthsToAdd` meses a uma data YYYY-MM-DD mantendo o dia (limitado ao fim do mês). */
export function addMonthsToDateString(
  dateStr: string,
  monthsToAdd: number,
): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const targetFirst = new Date(y, m - 1 + monthsToAdd, 1);
  const lastDay = new Date(
    targetFirst.getFullYear(),
    targetFirst.getMonth() + 1,
    0,
  ).getDate();
  const clampedDay = Math.min(d, lastDay);
  const yy = targetFirst.getFullYear();
  const mm = String(targetFirst.getMonth() + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function findCategoryByName(
  rawText: string,
  type?: TransactionType,
): string | null {
  const normalized = normalizeText(rawText);
  const pool = type ? CATEGORIES.filter((c) => c.type === type) : CATEGORIES;

  for (const cat of pool) {
    const labelNorm = normalizeText(cat.label);
    if (normalized.includes(labelNorm)) {
      return cat.id;
    }
  }

  // Tenta pelas palavras-chave
  if (type) {
    const detected = detectCategory(normalized, type);
    if (detected.matchedKeyword) return detected.category;
  } else {
    const exp = detectCategory(normalized, "expense");
    if (exp.matchedKeyword) return exp.category;
    const inc = detectCategory(normalized, "income");
    if (inc.matchedKeyword) return inc.category;
  }

  return null;
}

function extractInstallmentInfo(raw: string, normalized: string): {
  installmentCount?: number;
  overrideTotalCents?: number;
  startsNextMonth: boolean;
  cleanedRaw: string;
} {
  const startsNextMonth =
    normalized.includes("mes que vem") ||
    normalized.includes("proximo mes") ||
    normalized.includes("proxima fatura");

  let cleanedRaw = raw
    .replace(
      /,?\s*(?:a\s+)?(?:primeira\s+parcela\s+)?(?:comeca(?:ndo)?\s+)?(?:no\s+)?(?:m[eê]s\s+que\s+vem|pr[oó]ximo\s+m[eê]s)/gi,
      " ",
    )
    .trim();

  // Padrão: "em 3x de 100" ou "3x de 100,00" ou "3 vezes de 100"
  const perInstallmentRegex =
    /(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)\s+de\s+(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+(?:[.,]\d{1,2})?)/i;
  const perMatch = cleanedRaw.match(perInstallmentRegex);
  if (perMatch) {
    const count = Number(perMatch[1]);
    const perCents = parseCurrencyToCents(perMatch[2]);
    if (count >= 2 && count <= 48 && perCents) {
      cleanedRaw = cleanedRaw.replace(perMatch[0], " ").trim();
      return {
        installmentCount: count,
        overrideTotalCents: perCents * count,
        startsNextMonth,
        cleanedRaw,
      };
    }
  }

  // Padrão: "em 3x", "3x", "3 vezes", "parcelado em 3"
  const countRegex =
    /(?:parcelad[oa]\s+em\s+|em\s+)?(\d{1,2})\s*(?:x\b|vezes\b|parcelas?\b)/i;
  const countMatch = cleanedRaw.match(countRegex);
  if (countMatch) {
    const count = Number(countMatch[1]);
    if (count >= 2 && count <= 48) {
      cleanedRaw = cleanedRaw.replace(countMatch[0], " ").trim();
      return {
        installmentCount: count,
        startsNextMonth,
        cleanedRaw,
      };
    }
  }

  return { startsNextMonth, cleanedRaw };
}

function buildDescription(raw: string, matchedAmount?: string): string {
  let text = raw.trim();
  if (matchedAmount) {
    text = text.replace(matchedAmount, " ");
  }

  // Remove verbos e conectores comuns do início
  text = text
    .replace(
      /^(gastei|paguei|comprei|recebi|ganhei|entrou|foi|deu|pix\s+de|transferi)\b/i,
      " ",
    )
    .replace(
      /\b(hoje|ontem|anteontem|amanh[ãa]|pendente|a pagar|a receber|pago|recebido|parcelado|parcelada|um|uma)\b/gi,
      " ",
    )
    .replace(/\b(no|na|nos|nas|em|de|do|da|com|para|pra|por)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Interpreta uma frase em português natural (ex: "Pastel 5", "Tênis 300 em 3x")
 * e extrai tipo, valor em centavos, categoria, data, status, parcelamento e descrição.
 */
export function parseNaturalTransaction(rawInput: string): ParsedTransactionDraft {
  const raw = rawInput.trim();
  const normalized = normalizeText(raw);

  const isIncome = INCOME_KEYWORDS.some((kw) => normalized.includes(kw));
  const type: TransactionType = isIncome ? "income" : "expense";

  const installmentInfo = extractInstallmentInfo(raw, normalized);
  const extracted = extractAmountCents(
    installmentInfo.cleanedRaw,
    normalizeText(installmentInfo.cleanedRaw),
  );
  const amountCents =
    installmentInfo.overrideTotalCents ?? extracted.amountCents;

  const { date } = extractDate(normalized);

  const isPending =
    normalized.includes("pendente") ||
    normalized.includes("a pagar") ||
    normalized.includes("vou pagar") ||
    normalized.includes("a receber") ||
    normalized.includes("vence") ||
    normalized.includes("agendad") ||
    normalized.includes("amanha");

  const status: TransactionStatus = isPending ? "pending" : "paid";
  const { category, matchedKeyword } = detectCategory(normalized, type);
  const description =
    buildDescription(installmentInfo.cleanedRaw, extracted.matchedText) ||
    raw.slice(0, 60);

  const isNonPurchase = NON_PURCHASE_KEYWORDS.some((kw) =>
    normalized.includes(kw),
  );
  const isPurchaseLike = type === "expense" && !isNonPurchase;

  let confidence: "high" | "medium" | "low" = "low";
  if (amountCents > 0 && matchedKeyword) {
    confidence = "high";
  } else if (amountCents > 0) {
    confidence = "medium";
  }

  return {
    description,
    amountCents,
    type,
    category,
    date,
    status,
    confidence,
    matchedKeyword,
    installmentCount: installmentInfo.installmentCount,
    startsNextMonth: installmentInfo.startsNextMonth,
    isPurchaseLike,
  };
}
