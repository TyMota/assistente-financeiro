import {
  addMonthsToDateString,
  dateInMonth,
  getTodayDateString,
  isValidDateString,
  normalizeText,
  parseCurrencyToCents,
  shiftDays,
} from "./format";
import {
  getAllCategories,
  MAX_INSTALLMENTS,
  TransactionInput,
  TransactionStatus,
  TransactionType,
} from "./types";

export interface ParsedTransactionDraft extends TransactionInput {
  confidence: "high" | "medium" | "low";
  matchedKeyword?: string;
  /** Quantidade de parcelas detectada na frase (ex: "em 3x" -> 3) */
  installmentCount?: number;
  /** Se o usuário indicou que a 1ª parcela começa no próximo mês */
  startsNextMonth: boolean;
  /** "Todo mês", "mensal"... */
  isMonthly: boolean;
  /** True quando parece compra de bem/serviço (elegível para perguntar parcelamento) */
  isPurchaseLike: boolean;
}

// ---------- Palavras-chave ----------

type KeywordRule = { category: string; keywords: readonly string[] };

const EXPENSE_RULES: readonly KeywordRule[] = [
  {
    category: "food",
    keywords: [
      "mercado", "supermercado", "hortifruti", "acougue", "padaria", "pao",
      "almoco", "janta", "jantar", "cafe", "lanche", "restaurante", "ifood",
      "delivery", "pizza", "hamburguer", "comida", "bebida", "feira", "pastel",
      "coxinha", "sorvete", "doce", "acai", "sushi", "churrasco", "marmita",
      "rango", "atacadao", "carrefour", "mcdonalds",
    ],
  },
  {
    category: "clothing",
    keywords: [
      "tenis", "roupa", "camisa", "camiseta", "calca", "sapato", "sandalia",
      "chinelo", "vestido", "blusa", "jaqueta", "casaco", "meia", "cueca",
      "calcinha", "calcado", "vestuario", "bermuda", "short", "bone", "shein",
    ],
  },
  {
    category: "health",
    keywords: [
      "farmacia", "remedio", "medicamento", "medico", "consulta", "exame",
      "dentista", "hospital", "psicologo", "psicologa", "terapia", "academia",
      "saude", "plano de saude", "vacina", "oculos",
    ],
  },
  {
    category: "education",
    keywords: [
      "curso", "faculdade", "escola", "livro", "apostila", "aula",
      "treinamento", "educacao", "creche",
    ],
  },
  {
    category: "leisure",
    keywords: [
      "cinema", "teatro", "show", "viagem", "hotel", "bar", "boteco", "cerveja",
      "breja", "festa", "jogo", "netflix", "spotify", "streaming", "lazer",
      "passeio", "balada", "ingresso", "steam", "disney", "hbo", "prime video",
      "youtube premium", "role",
    ],
  },
  {
    category: "bills",
    keywords: [
      "luz", "energia", "agua", "internet", "wifi", "celular", "telefone",
      "gas", "fatura", "boleto", "conta", "assinatura", "plano", "imposto",
      "taxa", "ipva", "seguro", "emprestimo", "chip",
    ],
  },
  {
    category: "transport",
    keywords: [
      "uber", "99", "99pop", "taxi", "onibus", "metro", "trem", "passagem",
      "gasolina", "etanol", "alcool", "combustivel", "posto", "estacionamento",
      "pedagio", "oficina", "mecanico", "carro", "moto", "pneu", "bicicleta",
      "transporte",
    ],
  },
  {
    category: "housing",
    keywords: [
      "aluguel", "condominio", "iptu", "casa", "apartamento", "reforma",
      "manutencao", "movel", "moveis", "sofa", "geladeira", "fogao", "limpeza",
      "faxina", "diarista", "moradia", "pintura",
    ],
  },
];

const INCOME_RULES: readonly KeywordRule[] = [
  {
    category: "salary",
    keywords: ["salario", "holerite", "adiantamento", "decimo terceiro", "13o", "ferias"],
  },
  {
    category: "freelance",
    keywords: ["freelance", "freela", "projeto", "servico", "consultoria", "bico"],
  },
  {
    category: "investments",
    keywords: ["dividendo", "rendimento", "juros", "cdb", "tesouro", "acoes", "fii"],
  },
];

/** Verbos de saída vencem: "paguei o freelance do João" é despesa. */
const EXPENSE_VERBS = [
  "gastei", "paguei", "comprei", "pagar", "vou pagar", "torrei", "pix para",
  "pix pra", "transferi", "mandei", "doei", "emprestei",
];

const INCOME_KEYWORDS = [
  "recebi", "ganhei", "entrou", "caiu", "salario", "pagamento recebido",
  "freelance", "freela", "vendi", "venda", "reembolso", "rendimento",
  "dividendo", "bonus", "comissao", "pix recebido", "deposito", "receber",
  "13o", "decimo terceiro", "holerite",
];

const NON_PURCHASE_KEYWORDS = [
  "aluguel", "condominio", "iptu", "ipva", "luz", "energia", "agua", "gas",
  "internet", "boleto", "fatura", "transferencia", "transferi", "pix",
  "mensalidade", "imposto", "taxa", "emprestimo", "uber", "99", "mercado",
  "supermercado", "ifood", "restaurante", "gasolina", "combustivel", "posto",
];

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Compara por palavra inteira, aceitando plural simples.
 * Evita "casa" em "casaco", "bar" em "barbearia" e "luz" em "blusa".
 */
export function hasWord(normalized: string, word: string): boolean {
  const stem = word.endsWith("m")
    ? `${escapeRegex(word.slice(0, -1))}(?:m|ns)`
    : `${escapeRegex(word)}(?:s|es)?`;
  return new RegExp(`(?<![a-z0-9])${stem}(?![a-z0-9])`).test(normalized);
}

const hasAny = (normalized: string, words: readonly string[]) =>
  words.some((w) => hasWord(normalized, w));

function detectCategory(
  normalized: string,
  type: TransactionType,
): { category: string; matchedKeyword?: string } {
  const rules = type === "income" ? INCOME_RULES : EXPENSE_RULES;
  let best: { category: string; matchedKeyword: string } | null = null;
  // A palavra mais específica ganha: "plano de saúde" > "plano"
  for (const rule of rules) {
    for (const kw of rule.keywords) {
      if (
        (!best || kw.length > best.matchedKeyword.length) &&
        hasWord(normalized, kw)
      ) {
        best = { category: rule.category, matchedKeyword: kw };
      }
    }
  }
  return (
    best ?? { category: type === "income" ? "other_income" : "other_expense" }
  );
}

export function detectType(normalized: string): TransactionType {
  if (hasAny(normalized, EXPENSE_VERBS) && !/\ba receber\b|\brecebi\b/.test(normalized)) {
    return "expense";
  }
  return hasAny(normalized, INCOME_KEYWORDS) ? "income" : "expense";
}

export function findCategoryByName(
  rawText: string,
  type?: TransactionType,
): string | null {
  const normalized = normalizeText(rawText);
  const allCategories = getAllCategories();
  const pool = type ? allCategories.filter((c) => c.type === type) : allCategories;

  for (const cat of pool) {
    if (normalized.includes(normalizeText(cat.label))) return cat.id;
  }
  if (type !== "income" && /\bcontas\b/.test(normalized)) return "bills";
  if (/\boutr[oa]s\b/.test(normalized)) {
    return type === "income" ? "other_income" : "other_expense";
  }

  for (const t of type ? [type] : (["expense", "income"] as const)) {
    const detected = detectCategory(normalized, t);
    if (detected.matchedKeyword) return detected.category;
  }
  return null;
}

// ---------- Extração: cada passo consome o trecho que entendeu ----------

const MONEY = String.raw`\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?`;
const THOUSAND = String.raw`mil|k`;

const toCents = (num: string, suffix?: string): number => {
  if (suffix) {
    const value = Number(num.replace(",", "."));
    return Number.isFinite(value) ? Math.round(value * 1000 * 100) : 0;
  }
  return parseCurrencyToCents(num) ?? 0;
};

interface Cursor {
  text: string;
}

/** Remove o trecho do texto, deixando espaço no lugar. */
function consume(cursor: Cursor, regex: RegExp): RegExpMatchArray | null {
  const match = cursor.text.match(regex);
  if (!match || match.index === undefined) return null;
  cursor.text = `${cursor.text.slice(0, match.index)} ${cursor.text.slice(match.index + match[0].length)}`;
  return match;
}

const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];

function extractDate(cursor: Cursor, today: string): string | null {
  if (consume(cursor, /\b(?:n[oa]\s+)?anteontem\b/i)) return shiftDays(today, -2);
  if (consume(cursor, /\b(?:de\s+)?ontem\b/i)) return shiftDays(today, -1);
  if (consume(cursor, /\bdepois de amanh[aã](?![a-zà-ú])/i)) return shiftDays(today, 2);
  if (consume(cursor, /\bamanh[aã](?![a-zà-ú])/i)) return shiftDays(today, 1);
  if (consume(cursor, /\b(?:de\s+)?hoje\b/i)) return today;

  const ago = consume(cursor, /\b(?:h[aá]\s+)?(\d{1,2})\s+dias?\s+atr[aá]s\b/i);
  if (ago) return shiftDays(today, -Number(ago[1]));

  // 10/12 ou 10/12/2026
  const full = cursor.text.match(
    /(?:\b(?:no\s+)?(?:dia|em|vence(?:ndo)?)\s+)?(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?(?!\d)/i,
  );
  if (full) {
    const year = full[3]
      ? full[3].length === 2
        ? `20${full[3]}`
        : full[3]
      : today.slice(0, 4);
    const iso = `${year}-${full[2].padStart(2, "0")}-${full[1].padStart(2, "0")}`;
    if (isValidDateString(iso)) {
      cursor.text = cursor.text.replace(full[0], " ");
      return iso;
    }
  }

  // "dia 5": no mês corrente
  const day = consume(cursor, /\b(?:n[oa]\s+|todo\s+)?dia\s+(\d{1,2})\b(?!\s*(?:reais|,))/i);
  if (day) {
    const n = Number(day[1]);
    if (n >= 1 && n <= 31) return dateInMonth(today.slice(0, 7), n);
  }

  // "na sexta": a mais recente que já passou (ou a próxima, se for conta a pagar)
  const week = consume(
    cursor,
    /\b(?:(?:n[ao]|d[ao]|nest[ae]|ess[ae])\s+(domingo|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado)(?:-feira)?(?:\s+passad[ao])?(?![a-zà-ú])|(domingo|segunda|ter[cç]a|quarta|quinta|sexta|s[aá]bado)(?:-feira|\s+passad[ao]|\s*$))/i,
  );
  if (week) {
    const target = WEEKDAYS.indexOf(normalizeText(week[1] ?? week[2]));
    const [y, m, d] = today.split("-").map(Number);
    const current = new Date(y, m - 1, d).getDay();
    const back = (current - target + 7) % 7;
    return shiftDays(today, -(/passad/i.test(week[0]) && back === 0 ? 7 : back));
  }
  return null;
}

function extractInstallments(cursor: Cursor): {
  installmentCount?: number;
  totalCents?: number;
  startsNextMonth: boolean;
} {
  const startsNextMonth = Boolean(
    consume(
      cursor,
      /,?\s*(?:a\s+)?(?:(?:primeira|1[aª])\s+parcela\s+)?(?:[eé]\s+)?(?:come[cç]a(?:ndo)?\s+)?(?:n[oa]\s+|s[oó]\s+|pr[ao]\s+)?(?:m[eê]s\s+que\s+vem|pr[oó]xim[oa]\s+(?:m[eê]s|fatura))/i,
    ),
  );

  const isValid = (n: number) => n >= 2 && n <= MAX_INSTALLMENTS;
  const each = cursor.text.match(
    new RegExp(
      String.raw`(?:parcelad[oa]\s+)?(?:em\s+)?(?<!\d)(\d{1,2})\s*(?:x|vezes|parcelas?)\s*(?:de|por)\s+(?:r\$\s*)?(${MONEY})(?:\s*(?:reais|conto|pila))?`,
      "i",
    ),
  );
  if (each && isValid(Number(each[1]))) {
    const cents = parseCurrencyToCents(each[2]);
    if (cents) {
      cursor.text = cursor.text.replace(each[0], " ");
      return {
        installmentCount: Number(each[1]),
        totalCents: cents * Number(each[1]),
        startsNextMonth,
      };
    }
  }

  const count = cursor.text.match(
    /(?:parcelad[oa]\s+|dividid[oa]\s+)?(?:em\s+)?(?<!\d)(\d{1,2})\s*(?:x(?![a-z])|vezes\b|parcelas?\b)|parcelad[oa]\s+em\s+(\d{1,2})\b/i,
  );
  if (count) {
    const n = Number(count[1] ?? count[2]);
    if (isValid(n)) {
      cursor.text = cursor.text.replace(count[0], " ");
      return { installmentCount: n, startsNextMonth };
    }
  }
  return { startsNextMonth };
}

const NUMBER_WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
  sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40,
  cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
  cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400,
  quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800,
  novecentos: 900,
};

/** Números por extenso: "mil e duzentos", "cinco reais e cinquenta centavos". */
function extractSpokenAmount(cursor: Cursor): number {
  const tokens = [...cursor.text.matchAll(/\S+/g)].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    word: normalizeText(m[0]).replace(/[^a-z0-9]/g, ""),
  }));
  const isNumber = (w: string) => w === "mil" || Object.hasOwn(NUMBER_WORDS, w);

  type Run = { from: number; to: number; value: number; unit?: string };
  const runs: Run[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (!isNumber(tokens[i].word)) continue;
    let total = 0;
    let group = 0;
    let end = i;
    for (let j = i; j < tokens.length; j++) {
      const w = tokens[j].word;
      if (w === "mil") {
        total += (group || 1) * 1000;
        group = 0;
        end = j;
      } else if (Object.hasOwn(NUMBER_WORDS, w)) {
        group += NUMBER_WORDS[w];
        end = j;
      } else if (w !== "e" || !tokens[j + 1] || !isNumber(tokens[j + 1].word)) {
        break;
      }
    }
    const next = tokens[end + 1]?.word ?? "";
    const unit = /^(reais|real|contos?|pilas?|centavos?)$/.test(next) ? next : undefined;
    runs.push({ from: i, to: unit ? end + 1 : end, value: total + group, unit });
    i = end;
  }
  if (runs.length === 0) return 0;

  const isCents = (r: Run) => Boolean(r.unit?.startsWith("centavo"));
  // "um/uma" sozinho é artigo ("um pastel"), não valor
  const isArticle = (r: Run) =>
    !r.unit && r.from === r.to && /^uma?$/.test(tokens[r.from].word);
  const main =
    runs.find((r) => r.unit && !isCents(r)) ??
    runs.filter((r) => !isCents(r) && !isArticle(r)).at(-1);
  const centsRun = runs.find(isCents);
  const cents = (main?.value ?? 0) * 100 + (centsRun?.value ?? 0);

  for (const run of [main, centsRun]
    .filter((r): r is Run => Boolean(r))
    .sort((a, b) => b.from - a.from)) {
    cursor.text =
      cursor.text.slice(0, tokens[run.from].start) +
      " " +
      cursor.text.slice(tokens[run.to].end);
  }
  return cents;
}

/**
 * Acha o valor. Prioridade: com moeda ("R$ 50", "50 reais") > "2 mil"/"2k" >
 * com centavos > último número solto ("2 pizzas 80" -> 80).
 */
function extractAmount(cursor: Cursor): number {
  const patterns: Array<[RegExp, boolean]> = [
    [new RegExp(String.raw`r\$\s*(${MONEY})(?:\s*(${THOUSAND})\b)?`, "i"), true],
    [new RegExp(String.raw`(?<![\d.,])(${MONEY})\s*(?:reais|real|contos?|pilas?|pau|mangos?)\b`, "i"), false],
    [new RegExp(String.raw`(?<![\d.,a-z])(\d+(?:[.,]\d)?)\s*(${THOUSAND})\b`, "i"), true],
  ];
  for (const [regex, mayHaveSuffix] of patterns) {
    const match = cursor.text.match(regex);
    const cents = match ? toCents(match[1], mayHaveSuffix ? match[2] : undefined) : 0;
    if (match && cents > 0) {
      cursor.text = cursor.text.replace(match[0], " ");
      return cents;
    }
  }

  const loose = [
    ...cursor.text.matchAll(
      new RegExp(String.raw`(?<![\d.,a-zà-ú])(${MONEY})(?![\d]|[.,]\d|[a-zà-úº°ª%])`, "gi"),
    ),
  ];
  const chosen = loose.findLast((m) => /,\d{1,2}$/.test(m[1])) ?? loose.at(-1);
  if (chosen) {
    const cents = toCents(chosen[1]);
    if (cents > 0) {
      cursor.text =
        cursor.text.slice(0, chosen.index) +
        " " +
        cursor.text.slice(chosen.index + chosen[0].length);
      return cents;
    }
  }
  return extractSpokenAmount(cursor);
}

const LEADING_NOISE =
  /^(?:(?:hoje|eu|papi|ai|aí|e|a[ií]|gastei|paguei|comprei|recebi|ganhei|entrou|caiu|foi|deu|torrei|pix|transferi|mandei|vou|pagar|receber|tenho|anota|lan[cç]a|coloca|registra|valor|de|do|da|dos|das|no|na|nos|nas|em|com|para|pra|pro|por|o|a|os|as|um|uma|uns|umas|meu|minha|no valor de)\s+)+/i;
const TRAILING_NOISE =
  /(?:\s+(?:de|do|da|no|na|em|com|para|pra|pro|por|e|a|o|que|custou|foi|deu|valor|reais))+$/i;

function buildDescription(text: string): string {
  const clean = ` ${text} `
    .replace(
      /(?<![a-zà-ú])(?:pendente|a pagar|a receber|vou pagar|vence(?:ndo)?|agendad[oa]|recebid[oa]|parcelad[oa]|dividid[oa]|à vista|a vista|todo m[eê]s|todos os meses|por m[eê]s|mensal(?:mente)?)(?![a-zà-ú])/gi,
      " ",
    )
    .replace(/[,;:!?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const trimmed = `${clean} `
    .replace(LEADING_NOISE, "")
    .trim()
    .replace(TRAILING_NOISE, "")
    .trim()
    .slice(0, 100);
  return trimmed ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1) : "";
}

/**
 * Interpreta uma frase em português natural (ex: "Pastel 5", "Tênis 300 em 3x")
 * e extrai tipo, valor, categoria, data, status, parcelamento e descrição.
 */
export function parseNaturalTransaction(
  rawInput: string,
  today = getTodayDateString(),
): ParsedTransactionDraft {
  const raw = rawInput.trim();
  const normalized = normalizeText(raw);
  const type = detectType(normalized);
  const cursor: Cursor = { text: raw };

  const isMonthly =
    /\b(todo mes|todos os meses|por mes|mensal|mensalmente|todo dia \d{1,2})\b/.test(
      normalized,
    );

  const installments = extractInstallments(cursor);
  let date = extractDate(cursor, today);
  const amountCents = installments.totalCents ?? extractAmount(cursor);

  const saysPending =
    /\b(pendente|a pagar|vou pagar|tenho que pagar|a receber|vou receber|vence|vencendo|agendad[oa])\b/.test(
      normalized,
    );
  // "luz 120 vence dia 5" dito no dia 10 fala do próximo mês
  if (date && saysPending && date < today && /\bdia \d/.test(normalized)) {
    date = addMonthsToDateString(date, 1);
  }
  const weekday = WEEKDAYS.some((w) => hasWord(normalized, w));
  if (date && saysPending && weekday && date < today) date = shiftDays(date, 7);

  const status: TransactionStatus =
    saysPending || (date !== null && date > today) ? "pending" : "paid";

  // Sem valor e data: "presente 99" não é corrida de 99
  const remaining = normalizeText(cursor.text);
  const detected = detectCategory(remaining, type);
  const namedCategory = getAllCategories().find((candidate) =>
    candidate.type === type && normalizeText(remaining).includes(normalizeText(candidate.label)),
  );
  const category = namedCategory?.id ?? detected.category;
  const matchedKeyword = namedCategory?.label ?? detected.matchedKeyword;
  const description =
    buildDescription(cursor.text) ||
    (matchedKeyword
      ? matchedKeyword.charAt(0).toUpperCase() + matchedKeyword.slice(1)
      : type === "income"
        ? "Receita"
        : "Despesa");

  return {
    description,
    amountCents,
    type,
    category,
    date: date ?? today,
    status,
    confidence: amountCents <= 0 ? "low" : matchedKeyword ? "high" : "medium",
    matchedKeyword,
    installmentCount: type === "expense" ? installments.installmentCount : undefined,
    startsNextMonth: installments.startsNextMonth,
    isMonthly,
    isPurchaseLike:
      type === "expense" && !isMonthly && !hasAny(remaining, NON_PURCHASE_KEYWORDS),
  };
}

/**
 * Separa "pastel 5, uber 22 e mercado 130" em três frases.
 * Só separa se cada pedaço tiver um valor próprio; senão devolve a frase inteira.
 */
export function splitTransactions(raw: string): string[] {
  const parts = raw
    .split(/\s*[;\n]\s*|\s*,\s+(?!\d{1,2}\b(?!\s*reais))|\s+e\s+(?=(?:[^\d]*[a-zà-ú]{2,}[^\d]*)\d)/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) return [raw];
  const ok = parts.every((p) => /\d/.test(p) && /[a-zà-ú]{2,}/i.test(p.replace(/\b(?:reais|real|conto|em|x|vezes|parcelas?|de)\b/gi, "")) && !/^(?:em\s+)?\d{1,2}\s*(?:x|vezes|parcelas?)/i.test(p) && !/^(?:a\s+)?(?:primeira|1[aª])\s+parcela/i.test(p) && !/^(?:vence|dia|no dia)\b/i.test(p) && parseNaturalTransaction(p).amountCents > 0);
  if (!ok) return [raw];

  // O verbo do primeiro vale para os demais: "recebi 100 do João e 50 da Ana"
  const firstIsIncome = detectType(normalizeText(parts[0])) === "income";
  return parts.map((p, i) =>
    i > 0 && firstIsIncome && /\brecebi\b|\bganhei\b/i.test(parts[0]) && detectType(normalizeText(p)) === "expense" && !hasAny(normalizeText(p), EXPENSE_VERBS)
      ? `recebi ${p}`
      : p,
  );
}
