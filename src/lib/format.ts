const brlFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export function formatCurrencyFromCents(cents: number): string {
  return brlFormatter.format(cents / 100);
}

/** Versão curta para eixos de gráfico: 95000 -> "950", 1230000 -> "12,3 mil" */
export function formatCompactFromCents(cents: number): string {
  const value = cents / 100;
  const abs = Math.abs(value);
  if (abs >= 1_000_000) {
    return `${(value / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  }
  if (abs >= 1000) {
    return `${(value / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  }
  return value.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
}

/**
 * Converte texto em pt-BR para centavos inteiros.
 * Aceita "123,45", "1.234,56", "1.234" (milhar), "123.45" (decimal) e "R$ 50".
 * Retorna null se inválido ou <= 0.
 */
export function parseCurrencyToCents(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "").replace(/^R\$/i, "");
  if (!cleaned) return null;

  let normalized: string;
  if (cleaned.includes(",")) {
    if (!/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(cleaned)) return null;
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
    // "3.000" no Brasil é três mil, não três reais
    normalized = cleaned.replace(/\./g, "");
  } else {
    normalized = cleaned;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;

  const [intPart, decPart = ""] = normalized.split(".");
  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, "0"));

  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

/** Máscara de digitação estilo maquininha: "12345" -> "123,45" */
export function maskCurrencyInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").replace(/^0+/, "").slice(0, 11);
  if (!digits) return "";
  return centsToInputString(Number(digits));
}

export function centsToInputString(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function toDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Retorna YYYY-MM-DD de hoje no fuso local */
export function getTodayDateString(): string {
  return toDateString(new Date());
}

/** Retorna YYYY-MM atual no fuso local */
export function getCurrentMonthKey(): string {
  return getTodayDateString().slice(0, 7);
}

export function shiftDays(baseDate: string, deltaDays: number): string {
  const [y, m, d] = baseDate.split("-").map(Number);
  return toDateString(new Date(y, m - 1, d + deltaDays));
}

export function daysInMonth(monthKey: string): number {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month, 0).getDate();
}

/** Monta uma data no mês, limitando o dia ao fim do mês (31 -> 28/29/30). */
export function dateInMonth(monthKey: string, day: number): string {
  const safeDay = Math.min(Math.max(1, day), daysInMonth(monthKey));
  return `${monthKey}-${String(safeDay).padStart(2, "0")}`;
}

/** Soma meses mantendo o dia, limitado ao último dia do mês de destino. */
export function addMonthsToDateString(
  dateStr: string,
  monthsToAdd: number,
): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const target = new Date(y, m - 1 + monthsToAdd, 1);
  return dateInMonth(toDateString(target).slice(0, 7), d);
}

/** Calcula início e fim de um mês YYYY-MM */
export function getMonthRange(monthKey: string): { start: string; end: string } {
  return { start: `${monthKey}-01`, end: dateInMonth(monthKey, 31) };
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  return addMonthsToDateString(`${monthKey}-01`, delta).slice(0, 7);
}

/** Lista inclusiva de meses entre duas chaves YYYY-MM */
export function listMonthKeys(from: string, to: string): string[] {
  const keys: string[] = [];
  for (let key = from; key <= to; key = shiftMonthKey(key, 1)) keys.push(key);
  return keys;
}

export function isValidMonthKey(
  value: string | null | undefined,
): value is string {
  return Boolean(value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value));
}

export function formatMonthLabel(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  const label = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month - 1, 1));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatMonthShort(monthKey: string): string {
  const [year, month] = monthKey.split("-").map(Number);
  return new Intl.DateTimeFormat("pt-BR", { month: "short" })
    .format(new Date(year, month - 1, 1))
    .replace(".", "");
}

export function formatDateBR(dateStr: string): string {
  const [y, m, d] = dateStr.split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
}

/** "Hoje", "Ontem", "Amanhã" ou "Seg, 1 de dez" */
export function formatDayLabel(dateStr: string): string {
  const today = getTodayDateString();
  if (dateStr === today) return "Hoje";
  if (dateStr === shiftDays(today, -1)) return "Ontem";
  if (dateStr === shiftDays(today, 1)) return "Amanhã";
  const [y, m, d] = dateStr.split("-").map(Number);
  const label = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(new Date(y, m - 1, d))
    .replace(/\./g, "");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function isValidDateString(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return (
    date.getFullYear() === y &&
    date.getMonth() === m - 1 &&
    date.getDate() === d
  );
}

/** Minúsculas e sem acento, para comparar texto digitado */
export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}
