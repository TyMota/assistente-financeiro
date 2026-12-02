import {
  calculateBudgets,
  calculateDailyAllowance,
  calculateMonthSummary,
  findDueSoon,
  findOverdueBefore,
  isConventionalTransaction,
  sum,
} from "./finance";
import {
  formatCurrencyFromCents as brl,
  formatDayLabel,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayDateString,
  normalizeText,
  parseCurrencyToCents,
  shiftDays,
  shiftMonthKey,
} from "./format";
import {
  findCategoryByName,
  hasWord,
  parseNaturalTransaction,
  splitTransactions,
  type ParsedTransactionDraft,
} from "./naturalParser";
import {
  allowanceLine,
  budgetAlert,
  canTeaseRepeat,
  cashLine,
  correctedLine,
  deletedLine,
  helloLine,
  installmentLine,
  manyLine,
  paidLine,
  reactToTransaction,
  receivedLine,
  thanksLine,
  undoneLine,
} from "./papiVoice";
import { createRecurrence, deleteRecurrence } from "./recurrences";
import { getSettings, setBudget } from "./settings";
import {
  createInstallmentTransactions,
  createTransaction,
  deleteTransaction,
  listTransactionsBetweenMonths,
  restoreTransactions,
  toggleTransactionStatus,
  updateInstallmentGroupCategory,
  updateTransactionFields,
} from "./transactions";
import { getCategoryLabel, MAX_INSTALLMENTS, Transaction } from "./types";
import { calculateCreditCardAvailableLimit, calculateCreditCardInvoices, listCreditCards } from "./creditCards";
import { getStore } from "./store";

/** Último lançamento da conversa, alvo de "na verdade foi 35", "em 3x", "apaga"... */
export interface TrackedTransaction {
  /** Lançamento salvo (a 1ª parcela, se parcelado) */
  tx: Transaction;
  /** Descrição sem o sufixo (1/3) */
  description: string;
  /** Valor total da compra */
  totalCents: number;
  /** Data da compra (a 1ª parcela pode cair no mês seguinte) */
  baseDate: string;
  startsNextMonth: boolean;
  creditCardId?: string;
}

export type PendingQuestion =
  | { kind: "ask_if_installment" | "ask_installment_count"; startsNextMonth: boolean }
  | { kind: "ask_scope_amount"; newAmountCents: number }
  | { kind: "ask_scope_delete" }
  /** Paguei X: já existe X pendente. É a mesma conta? */
  | { kind: "ask_settle"; pending: Transaction; draft: ParsedTransactionDraft }
  /** Falta o valor: guarda a frase original */
  | { kind: "ask_amount"; text: string };

/** Como reverter a última ação */
interface UndoAction {
  remove: string[];
  restore: Transaction[];
  unpay: string[];
  recurrenceId?: string;
}

export interface ConversationState {
  last: TrackedTransaction | null;
  question: PendingQuestion | null;
  undo: UndoAction | null;
}

export const INITIAL_CONVERSATION: ConversationState = {
  last: null,
  question: null,
  undo: null,
};

export interface EngineResult {
  reply: string;
  nextState: ConversationState;
  mutated: boolean;
  /** Lançamentos para mostrar como comprovante no chat */
  receipts?: Transaction[];
}

export function getQuickReplies(question: PendingQuestion | null): string[] {
  switch (question?.kind) {
    case "ask_if_installment":
      return ["À vista", "2x", "3x", "6x", "10x"];
    case "ask_installment_count":
      return ["2x", "3x", "4x", "6x", "10x"];
    case "ask_scope_amount":
    case "ask_scope_delete":
      return ["Só a parcela", "A compra toda", "Deixa quieto"];
    case "ask_settle":
      return ["É essa", "É outra"];
    default:
      return [];
  }
}

const NO_UNDO: UndoAction = { remove: [], restore: [], unpay: [] };

const isYes = (n: string) =>
  /^(sim|s|foi|foi sim|isso|isso mesmo|claro|aham|uhum|pode|e essa|essa|parcelad[oa]|com certeza)$/.test(n);
const isNo = (n: string) =>
  /^(nao|n|a vista|avista|foi a vista|nao foi|nenhuma|deixa quieto|deixa|cancela|cancelar|esquece|e outra|outra|nada)$/.test(n);

function standaloneCount(norm: string): number | null {
  const match = norm.match(
    /^(?:foi\s+)?(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)?(?:\s+.*mes que vem)?$/,
  );
  const n = match ? Number(match[1]) : 0;
  return n >= 2 && n <= MAX_INSTALLMENTS ? n : null;
}

const saysNextMonth = (norm: string) => /mes que vem|proximo mes/.test(norm);

// ---------- Ações ----------

async function saveInstallments(
  uid: string,
  target: Omit<TrackedTransaction, "tx"> & { tx?: Transaction; category: string },
  count: number,
  startsNextMonth: boolean,
  firstStatus?: Transaction["status"],
): Promise<EngineResult> {
  const replaced = target.tx;
  const created = await createInstallmentTransactions(uid, {
    description: target.description,
    totalCents: target.totalCents,
    category: target.category,
    creditCardId: target.creditCardId,
    baseDate: target.baseDate,
    count,
    startsNextMonth,
    firstStatus,
    replaceSingleId: replaced && !replaced.installmentGroupId ? replaced.id : undefined,
    replaceGroupId: replaced?.installmentGroupId,
  });
  const amounts = created.transactions.map((t) => t.amountCents);
  const lastDiffers = amounts.at(-1) !== amounts[0];
  return {
    reply: `✅ ${target.description}: ${brl(target.totalCents)} em ${count}x de ${brl(amounts[0])}${
      lastDiffers ? ` (a última fica ${brl(amounts.at(-1) ?? 0)})` : ""
    }, ${startsNextMonth ? "começando mês que vem" : "começando neste mês"}. ${installmentLine()}`,
    receipts: [created.transactions[0]],
    nextState: {
      last: {
        tx: created.transactions[0],
        description: target.description,
        totalCents: target.totalCents,
        baseDate: target.baseDate,
        startsNextMonth,
      },
      question: null,
      undo: {
        remove: created.transactions.map((t) => t.id),
        // Um grupo antigo não dá para remontar aqui; a compra à vista dá
        restore: replaced && !replaced.installmentGroupId ? [replaced] : [],
        unpay: [],
      },
    },
    mutated: true,
  };
}

function track(tx: Transaction): TrackedTransaction {
  return {
    tx,
    description: tx.description,
    totalCents: tx.amountCents,
    baseDate: tx.date,
    startsNextMonth: false,
    creditCardId: tx.creditCardId,
  };
}

/** Avisos de teto para as categorias tocadas. */
async function budgetAlerts(uid: string, txs: Transaction[]): Promise<string[]> {
  const expenses = txs.filter((t) => isConventionalTransaction(t) && t.type === "expense");
  if (expenses.length === 0) return [];
  const { budgets } = await getSettings(uid);
  const touched = new Set(
    expenses.map((t) => t.category).filter((c) => budgets[c] !== undefined),
  );
  if (touched.size === 0) return [];
  const month = expenses[0].date.slice(0, 7);
  const summary = calculateMonthSummary(
    await listTransactionsBetweenMonths(uid, month, month),
  );
  return calculateBudgets(summary, budgets)
    .filter((b) => touched.has(b.categoryId))
    .map(budgetAlert)
    .filter((line): line is string => line !== null);
}

/** Quantas vezes esse mesmo gasto apareceu no mês, para o Papi pegar no pé com o número certo. */
async function countThisMonth(uid: string, tx: Transaction): Promise<number> {
  if (tx.type !== "expense" || !canTeaseRepeat(tx.category)) return 1;
  const month = tx.date.slice(0, 7);
  const name = normalizeText(tx.description);
  const items = await listTransactionsBetweenMonths(uid, month, month);
  return items.filter(
    (t) => t.type === "expense" && normalizeText(t.description) === name,
  ).length;
}

function describeSaved(tx: Transaction): string {
  const when = tx.date === getTodayDateString() ? "" : `, ${formatDayLabel(tx.date).toLowerCase()}`;
  const pending =
    tx.status === "pending"
      ? tx.type === "income"
        ? " (a receber)"
        : " (a pagar)"
      : "";
  return `✅ ${tx.description}: ${brl(tx.amountCents)} em ${getCategoryLabel(tx.category)}${when}${pending}.`;
}

const draftToInput = (d: ParsedTransactionDraft) => ({
  description: d.description,
  amountCents: d.amountCents,
  type: d.type,
  category: d.category,
  date: d.date,
  status: d.status,
});

async function saveDraft(
  uid: string,
  draft: ParsedTransactionDraft,
): Promise<EngineResult> {
  if (draft.isMonthly) return saveMonthly(uid, draft);

  if (draft.installmentCount) {
    return saveInstallments(
      uid,
      {
        description: draft.description,
        totalCents: draft.amountCents,
        category: draft.category,
        baseDate: draft.date,
        startsNextMonth: draft.startsNextMonth,
      },
      draft.installmentCount,
      draft.startsNextMonth,
      draft.status,
    );
  }

  const tx = await createTransaction(uid, draftToInput(draft));
  const alerts = await budgetAlerts(uid, [tx]);

  let question: PendingQuestion | null = null;
  let tail = reactToTransaction(tx, {
    timesThisMonth: await countThisMonth(uid, tx),
  });
  if (draft.isPurchaseLike && draft.startsNextMonth) {
    question = { kind: "ask_installment_count", startsNextMonth: true };
    tail = "Em quantas parcelas?";
  } else if (
    draft.isPurchaseLike &&
    tx.status === "paid" &&
    tx.amountCents > 10_000
  ) {
    question = { kind: "ask_if_installment", startsNextMonth: false };
    tail = `${tail} Foi à vista ou parcelou?`;
  }

  return {
    reply: [`${describeSaved(tx)} ${tail}`, ...alerts].join("\n"),
    receipts: [tx],
    nextState: {
      last: track(tx),
      question,
      undo: { ...NO_UNDO, remove: [tx.id] },
    },
    mutated: true,
  };
}

async function saveMonthly(
  uid: string,
  draft: ParsedTransactionDraft,
): Promise<EngineResult> {
  const dayOfMonth = Number(draft.date.slice(8));
  const startMonth = draft.date.slice(0, 7);
  const recurrence = await createRecurrence(
    uid,
    {
      description: draft.description,
      amountCents: draft.amountCents,
      type: draft.type,
      category: draft.category,
      dayOfMonth,
      startMonth,
      active: true,
    },
    draft.status,
  );
  return {
    reply: `🔁 ${draft.description}: ${brl(draft.amountCents)} todo dia ${dayOfMonth}. ${
      draft.type === "income"
        ? "Todo mês eu pergunto se caiu. E pergunto alto."
        : "Todo mês eu lembro. Esquecer, só se for de propósito."
    }`,
    nextState: {
      last: null,
      question: null,
      undo: {
        ...NO_UNDO,
        recurrenceId: recurrence.id,
        remove: [`rec_${recurrence.id}_${startMonth}`],
      },
    },
    mutated: true,
  };
}

async function saveMany(uid: string, parts: string[]): Promise<EngineResult> {
  const saved: Transaction[] = [];
  let remove: string[] = [];
  for (const part of parts) {
    const draft = parseNaturalTransaction(part);
    if (draft.isMonthly || draft.installmentCount) {
      const result = await saveDraft(uid, draft);
      saved.push(...(result.receipts ?? []));
      remove = remove.concat(result.nextState.undo?.remove ?? []);
    } else {
      const tx = await createTransaction(uid, draftToInput(draft));
      saved.push(tx);
      remove.push(tx.id);
    }
  }
  const alerts = await budgetAlerts(uid, saved);
  const out = sum(saved.filter((t) => t.type === "expense"));
  const inn = sum(saved.filter((t) => t.type === "income"));
  const totals = [
    out > 0 ? `${brl(out)} de saída` : "",
    inn > 0 ? `${brl(inn)} de entrada` : "",
  ].filter(Boolean);
  return {
    reply: [
      `✅ ${parts.length} lançamentos de uma vez: ${totals.join(" e ")}. ${manyLine()}`,
      ...alerts,
    ].join("\n"),
    receipts: saved,
    nextState: {
      last: saved.length ? track(saved[saved.length - 1]) : null,
      question: null,
      undo: { ...NO_UNDO, remove },
    },
    mutated: true,
  };
}

async function settle(uid: string, tx: Transaction, amountCents?: number): Promise<EngineResult> {
  if (amountCents && amountCents !== tx.amountCents) {
    await updateTransactionFields(uid, tx.id, { amountCents, status: "paid" });
  } else {
    await toggleTransactionStatus(uid, tx.id, "paid");
  }
  const paid: Transaction = {
    ...tx,
    status: "paid",
    amountCents: amountCents ?? tx.amountCents,
  };
  return {
    reply: `✅ ${paid.description} (${brl(paid.amountCents)}) marcada como ${
      tx.type === "income" ? "recebida" : "paga"
    }. ${tx.type === "income" ? receivedLine() : paidLine()}`,
    receipts: [paid],
    nextState: {
      last: track(paid),
      question: null,
      undo: { ...NO_UNDO, restore: [tx] },
    },
    mutated: true,
  };
}

async function removeLast(
  uid: string,
  last: TrackedTransaction,
  scope: "one" | "all",
): Promise<EngineResult> {
  const removed = await deleteTransaction(uid, last.tx.id, scope);
  return {
    reply: `🗑️ ${last.description}${removed.length > 1 ? ` e suas ${removed.length} parcelas` : ""}: ${deletedLine()} Se foi engano, mande “desfaz”.`,
    nextState: {
      last: null,
      question: null,
      undo: { ...NO_UNDO, restore: removed },
    },
    mutated: true,
  };
}

// ---------- Perguntas ----------

const STOP_WORDS = new Set([
  "paguei", "pagar", "recebi", "conta", "boleto", "fatura", "parcela", "hoje",
  "ontem", "de", "da", "do", "a", "o", "as", "os", "um", "uma", "ja", "eu",
  "minha", "meu", "com", "no", "na", "reais", "mes", "todo",
]);

/** Pendência cujo nome combina com a frase ("paguei a luz"). */
async function findPendingMatch(
  uid: string,
  norm: string,
  type: Transaction["type"],
): Promise<Transaction | null> {
  const words = norm
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  if (words.length === 0) return null;
  const month = getCurrentMonthKey();
  const items = await listTransactionsBetweenMonths(
    uid,
    shiftMonthKey(month, -2),
    shiftMonthKey(month, 1),
  );
  return (
    items
      .filter((t) => t.status === "pending" && t.type === type)
      .sort((a, b) => a.date.localeCompare(b.date))
      .find((t) => {
        const desc = normalizeText(t.description);
        return words.every((w) => hasWord(desc, w));
      }) ?? null
  );
}

interface Period {
  start: string;
  end: string;
  label: string;
}

function extractPeriod(norm: string, today: string): Period {
  const month = today.slice(0, 7);
  if (/\bhoje\b/.test(norm)) return { start: today, end: today, label: "hoje" };
  if (/\bontem\b/.test(norm)) {
    const d = shiftDays(today, -1);
    return { start: d, end: d, label: "ontem" };
  }
  if (/\bsemana\b/.test(norm)) {
    return { start: shiftDays(today, -6), end: today, label: "nos últimos 7 dias" };
  }
  if (/mes passado|ultimo mes/.test(norm)) {
    const key = shiftMonthKey(month, -1);
    return { start: `${key}-01`, end: `${key}-31`, label: `em ${formatMonthLabel(key).toLowerCase()}` };
  }
  return { start: `${month}-01`, end: `${month}-31`, label: "neste mês" };
}

const QUESTION =
  /\?|^(quanto|quanta|qual|quais|como|onde|cade|o que|oq|quando|mostra|me mostra|resumo|resume|ver|meu saldo|saldo|posso)\b/;

async function answerQuestion(uid: string, norm: string): Promise<string | null> {
  if (!QUESTION.test(norm) && !/cartao|fatura/.test(norm)) return null;
  const today = getTodayDateString();
  const month = today.slice(0, 7);
  const all = await listTransactionsBetweenMonths(uid, shiftMonthKey(month, -3), shiftMonthKey(month, 1));
  const current = all.filter((t) => t.date.startsWith(month));
  const summary = calculateMonthSummary(current);
  const overdueBefore = findOverdueBefore(all, month);
  const { budgets } = await getSettings(uid);

  if (/cartao|fatura|limite disponivel/.test(norm)) {
    const [cards, cardTransactions] = await Promise.all([listCreditCards(uid), getStore().listAll(uid)]);
    if (!cards.length) return "Você ainda não cadastrou cartão. Cadastre um na aba Cartões para eu consultar limites e faturas reais.";
    return cards.map((card) => {
      const available = calculateCreditCardAvailableLimit(card, cardTransactions);
      const due = calculateCreditCardInvoices(card, cardTransactions).filter((invoice) => invoice.remainingCents > 0).sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 2);
      const bills = due.length ? due.map((invoice) => `${brl(invoice.remainingCents)} vence ${formatDayLabel(invoice.dueDate).toLowerCase()} (${invoice.status === "overdue" ? "vencida" : invoice.status === "open" ? "aberta" : "fechada"})`).join("; ") : "sem fatura pendente";
      return `• ${card.name} (${card.brand}): disponível ${brl(available)}; ${bills}.`;
    }).join("\n");
  }

  if (/posso gastar|da pra gastar|sobra por dia|gastar por dia|posso comprar/.test(norm)) {
    const allowance = calculateDailyAllowance(summary, month, overdueBefore);
    if (!allowance) return null;
    const left =
      allowance.daysLeft === 1 ? "último dia do mês" : `faltam ${allowance.daysLeft} dias, contando hoje`;
    return allowance.availableCents > 0
      ? `Até ${brl(allowance.perDayCents)} por dia (${left}). ${allowanceLine(allowance)}`
      : allowanceLine(allowance);
  }

  if (/vence|vencer|a pagar|pendente|atrasad|contas|boletos/.test(norm)) {
    const overdue = all.filter((t) => isConventionalTransaction(t) && t.type === "expense" && t.status === "pending" && t.date < today);
    const days = /semana/.test(norm) ? 7 : 15;
    const until = shiftDays(today, days);
    const soon = findDueSoon(all, days);
    const [cards, cardTransactions] = await Promise.all([listCreditCards(uid), getStore().listAll(uid)]);
    const cardInvoices = cards.flatMap((card) => calculateCreditCardInvoices(card, cardTransactions).filter((invoice) => invoice.remainingCents > 0));
    const overdueCards = cardInvoices.filter((invoice) => invoice.dueDate < today);
    const soonCards = cardInvoices.filter((invoice) => invoice.dueDate >= today && invoice.dueDate <= until);
    if (overdue.length + soon.length + overdueCards.length + soonCards.length === 0) {
      return "Nada atrasado e nada vencendo nos próximos dias. Desconfie.";
    }
    const line = (t: Transaction) => `• ${t.description}: ${brl(t.amountCents)} (${formatDayLabel(t.date).toLowerCase()})`;
    return [
      overdue.length ? `🔥 Atrasado, ${brl(sum(overdue))}:` : "",
      ...overdue.slice(0, 5).map(line),
      ...overdueCards.map((invoice) => `• Fatura ${cards.find((card) => card.id === invoice.cardId)?.name ?? "cartão"}: ${brl(invoice.remainingCents)} (${formatDayLabel(invoice.dueDate).toLowerCase()})`),
      overdue.length > 5 ? `• e mais ${overdue.length - 5}` : "",
      soon.length ? `📅 Vem aí, ${brl(sum(soon))}:` : "",
      ...soon.slice(0, 6).map(line),
      ...soonCards.map((invoice) => `• Fatura ${cards.find((card) => card.id === invoice.cardId)?.name ?? "cartão"}: ${brl(invoice.remainingCents)} (${formatDayLabel(invoice.dueDate).toLowerCase()})`),
      soon.length > 6 ? `• e mais ${soon.length - 6}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  if (/saldo|quanto (eu )?tenho|quanto sobr/.test(norm)) {
    return `Realizado no mês: ${brl(summary.balanceCents)}. Contando o que falta entrar e sair: ${brl(summary.projectedBalanceCents)}.${
      overdueBefore.length ? ` E tem ${brl(sum(overdueBefore))} atrasado de meses anteriores.` : ""
    }`;
  }

  if (/teto|orcamento|limite/.test(norm)) {
    const list = calculateBudgets(summary, budgets);
    if (!list.length) return "Você não botou teto em nada. Mande “teto de lazer 300” que eu fico de olho.";
    return list
      .map((b) => `• ${b.label}: ${brl(b.spentCents)} de ${brl(b.limitCents)} (${b.percentage}%)`)
      .join("\n");
  }

  const period = extractPeriod(norm, today);
  const inPeriod = all.filter((t) => t.date >= period.start && t.date <= period.end);

  if (/recebi|ganhei|entrou|receita/.test(norm)) {
    const received = sum(inPeriod.filter((t) => t.type === "income" && t.status === "paid"));
    return received > 0
      ? `Entrou ${brl(received)} ${period.label}. Já pode respirar. Pouquinho.`
      : `Não entrou nada ${period.label}. Cadê o salário? Fugiu, foi?`;
  }

  if (/gastei|gasto|gastos|torrei|paguei|despesa|foi embora|foi parar/.test(norm)) {
    const paid = inPeriod.filter((t) => isConventionalTransaction(t) && t.type === "expense" && t.status === "paid");
    if (/onde|mais|maior/.test(norm)) {
      const top = calculateMonthSummary(paid).expenseByCategory.slice(0, 3);
      if (!top.length) return `Nenhum gasto pago ${period.label}. Aonde! Conte direito.`;
      return [`Pódio do prejuízo ${period.label}:`, ...top.map((c, i) => `${["🥇", "🥈", "🥉"][i]} ${c.label}: ${brl(c.totalCents)} (${c.percentage}%)`)].join("\n");
    }
    const question = norm.replace(/\b(quanto|gastei|gasto|gastos|paguei|hoje|ontem|semana|mes|passado|contas?)\b/g, " ");
    const category = findCategoryByName(question, "expense");
    const label = category ? ` com ${getCategoryLabel(category).toLowerCase()}` : "";
    const items = category ? paid.filter((t) => t.category === category) : paid;
    if (!items.length) return `Nada gasto${label} ${period.label}. Juízo ou migué?`;
    return `Você gastou ${brl(sum(items))}${label} ${period.label}, em ${items.length} ${items.length === 1 ? "lançamento" : "lançamentos"}.`;
  }

  if (/resumo|resume|como (estou|ta|esta|anda|vai|foi)|mes/.test(norm)) {
    const top = summary.expenseByCategory[0];
    return [
      `Neste mês entrou ${brl(summary.paidIncomeCents)} e saiu ${brl(summary.paidExpenseCents)}.`,
      `Falta pagar ${brl(summary.pendingExpenseCents)} e receber ${brl(summary.pendingIncomeCents)}.`,
      `Previsão de fechar em ${brl(summary.projectedBalanceCents)}.`,
      top ? `Quem mais come o dinheiro: ${top.label} (${top.percentage}%).` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  return null;
}

const HELP = [
  "Preste atenção, que eu não vou desenhar:",
  "• Gasto: “pastel 5, uber 22 e mercado 130”",
  "• Entrada: “recebi 3.000 de salário”",
  "• Parcelado: “tênis 300 em 3x”",
  "• Todo mês: “netflix 45 todo mês dia 10”",
  "• A pagar: “luz 120 vence dia 15” e depois “paguei a luz”",
  "• Teto: “teto de lazer 300”",
  "• Perguntas: “quanto posso gastar?”, “o que vence essa semana?”",
  "• Errou? “na verdade foi 35”, “muda para lazer”, “apaga” ou “desfaz”",
].join("\n");

// ---------- Motor ----------

export async function processAssistantMessage(params: {
  uid: string;
  rawText: string;
  state: ConversationState;
}): Promise<EngineResult> {
  const { uid, state } = params;
  const text = params.rawText.trim().slice(0, 500);
  const norm = normalizeText(text).replace(/[.!]+$/, "").trim();
  const { last, question } = state;

  const say = (reply: string, nextQuestion: PendingQuestion | null = null): EngineResult => ({
    reply,
    nextState: { ...state, question: nextQuestion },
    mutated: false,
  });

  if (!text) return say("Diga alguma coisa. Ex: “pastel 5”.", question);

  // 1. Resposta a uma pergunta em aberto
  if (question && last) {
    if (question.kind === "ask_if_installment" || question.kind === "ask_installment_count") {
      if (isNo(norm)) return say(cashLine());
      if (question.kind === "ask_if_installment" && isYes(norm)) {
        return say("Em quantas parcelas?", { ...question, kind: "ask_installment_count" });
      }
      const count = standaloneCount(norm);
      if (count) {
        return saveInstallments(
          uid,
          { ...last, category: last.tx.category },
          count,
          question.startsNextMonth || saysNextMonth(norm),
          last.tx.status,
        );
      }
    }
    if (question.kind === "ask_scope_amount" || question.kind === "ask_scope_delete") {
      if (isNo(norm)) return say("Deixei quieto. Raro você me pedir pra não fazer nada.");
      const whole = /compra|total|tud[oa]|toda|completa|todas/.test(norm);
      const single = !whole && /parcela|essa|esta/.test(norm);
      if (question.kind === "ask_scope_delete" && (whole || single)) {
        return removeLast(uid, last, whole ? "all" : "one");
      }
      if (question.kind === "ask_scope_amount" && single) {
        return changeAmount(uid, state, last, question.newAmountCents);
      }
      if (question.kind === "ask_scope_amount" && whole) {
        return saveInstallments(
          uid,
          { ...last, totalCents: question.newAmountCents, category: last.tx.category },
          last.tx.installmentTotal ?? 2,
          last.startsNextMonth,
        );
      }
    }
  }
  if (question?.kind === "ask_settle") {
    if (isYes(norm)) return settle(uid, question.pending, question.draft.amountCents);
    if (isNo(norm)) return saveDraft(uid, question.draft);
  }
  if (question?.kind === "ask_amount") {
    if (isNo(norm)) return say("Esqueci. Queria eu que o banco fosse assim.");
    if (/^(?:foi |deu |r\$ ?)?\d[\d.,]*(?: ?(?:mil|k))?(?: reais| conto| pila)?$/.test(norm)) {
      return saveDraft(uid, parseNaturalTransaction(`${question.text} ${text}`));
    }
  }

  // 2. Conversa e ajuda
  if (/^(ajuda|help|socorro|como funciona|o que voce faz|comandos)\b/.test(norm)) return say(HELP);
  if (/^(oi+|ola|opa|e ai|eai|fala|fala papi|bom dia|boa tarde|boa noite|papi|salve)( papi)?[?]?$/.test(norm)) {
    return say(
      helloLine(),
    );
  }
  if (/^(valeu|obrigad[oa]|brigad[oa]|vlw|tmj|show)\b/.test(norm)) {
    return say(thanksLine());
  }

  // 3. Desfazer
  if (/^(desfaz|desfazer|desfaca|volta|cancela isso|ctrl ?z)\b/.test(norm)) {
    const { undo } = state;
    if (!undo) return say("Desfazer o quê? Não tem nada pendurado aqui.");
    // Restaura antes de apagar: se algo falhar, sobra em vez de sumir
    if (undo.restore.length) await restoreTransactions(uid, undo.restore);
    for (const id of undo.remove) await deleteTransaction(uid, id);
    for (const id of undo.unpay) await toggleTransactionStatus(uid, id, "pending");
    if (undo.recurrenceId) await deleteRecurrence(uid, undo.recurrenceId);
    return {
      reply: undoneLine(),
      nextState: { last: undo.restore[0] ? track(undo.restore[0]) : null, question: null, undo: null },
      mutated: true,
    };
  }

  // 4. Correções sobre o último lançamento
  if (last) {
    const correction = await correctLast(uid, state, last, text, norm);
    if (correction) return correction;
  } else if (/^(exclui|apaga|deleta|remove)\w*$/.test(norm)) {
    return say("Apagar o quê? Você não me disse nada ainda. Vá em Lançamentos, que lá tem tudo.");
  }

  // 5. Teto por categoria
  const budget = norm.match(/^(?:(tira|remove|apaga|cancela)\w*\s+(?:o\s+)?)?(?:(?:define|coloca|bota|cria|muda)\w*\s+)?(?:o\s+|um\s+)?(?:teto|orcamento|limite)\b(.*)$/);
  if (budget && !norm.includes("?")) {
    const category = findCategoryByName(budget[2], "expense");
    if (!category) return say("De qual categoria? Ex: “teto de lazer 300”.");
    if (budget[1]) {
      await setBudget(uid, category, null);
      return { ...say(`Tirei o teto de ${getCategoryLabel(category)}. Agora é no seu juízo.`), mutated: true };
    }
    const cents = parseNaturalTransaction(budget[2]).amountCents;
    if (cents <= 0) return say(`Qual o valor? Ex: “teto de ${getCategoryLabel(category).toLowerCase()} 300”.`);
    await setBudget(uid, category, cents);
    return {
      ...say(`🧢 Teto de ${getCategoryLabel(category)}: ${brl(cents)} por mês. Tô com um olho em você. O outro tá piscando.`),
      mutated: true,
    };
  }

  // 6. Perguntas
  const answer = await answerQuestion(uid, norm);
  if (answer) return say(answer);
  if (norm.includes("?")) return say(`Essa aí eu não sei, e não vou inventar.\n${HELP}`);

  // 7. Vários de uma vez
  const parts = splitTransactions(text);
  if (parts.length > 1) return saveMany(uid, parts);

  // 8. Um lançamento (ou baixa de uma conta pendente)
  const draft = parseNaturalTransaction(text);
  if (/^(ja )?(paguei|quitei|recebi)\b/.test(norm) && !draft.isMonthly && !draft.installmentCount) {
    const pending = await findPendingMatch(uid, norm, draft.type);
    if (pending && (draft.amountCents <= 0 || draft.amountCents === pending.amountCents)) {
      return settle(uid, pending);
    }
    if (pending) {
      return say(
        `Você tem “${pending.description}” pendente de ${brl(pending.amountCents)} (${formatDayLabel(pending.date).toLowerCase()}). É essa que você pagou por ${brl(draft.amountCents)}?`,
        { kind: "ask_settle", pending, draft },
      );
    }
  }

  if (draft.amountCents <= 0) {
    if (draft.confidence === "low" && !draft.matchedKeyword) {
      return say("Oxe, não entendi foi nada. Diga o que foi e quanto, tipo “pastel 5”. Ou mande “ajuda”.");
    }
    return say(`E quanto foi ${draft.description.toLowerCase()}?`, { kind: "ask_amount", text });
  }
  return saveDraft(uid, draft);
}

async function changeAmount(
  uid: string,
  state: ConversationState,
  last: TrackedTransaction,
  cents: number,
): Promise<EngineResult> {
  await updateTransactionFields(uid, last.tx.id, { amountCents: cents });
  const tx = { ...last.tx, amountCents: cents };
  return {
    reply: `✅ Corrigido: ${tx.description} agora é ${brl(cents)}. ${correctedLine()}`,
    receipts: [tx],
    nextState: {
      ...state,
      last: { ...last, tx, totalCents: tx.installmentGroupId ? last.totalCents : cents },
      question: null,
      undo: { ...NO_UNDO, restore: [last.tx] },
    },
    mutated: true,
  };
}

async function correctLast(
  uid: string,
  state: ConversationState,
  last: TrackedTransaction,
  text: string,
  norm: string,
): Promise<EngineResult | null> {
  const isGroup = Boolean(last.tx.installmentGroupId);
  const ask = (reply: string, question: PendingQuestion): EngineResult => ({
    reply,
    nextState: { ...state, question },
    mutated: false,
  });

  // "apaga", "apaga a compra toda"
  if (/^(exclui|apaga|deleta|remove)\w*(\s+(isso|esse|essa|a|o|ultim[oa]|lancamento|compra|parcela|tudo|toda|todas|as|so|inteira|completa))*$/.test(norm)) {
    if (!isGroup) return removeLast(uid, last, "one");
    if (/compra|tudo|toda|completa|inteira/.test(norm)) return removeLast(uid, last, "all");
    if (/parcela/.test(norm)) return removeLast(uid, last, "one");
    return ask("Essa compra é parcelada. Apago só a parcela ou a compra toda?", { kind: "ask_scope_delete" });
  }

  // "muda para alimentação", "categoria transporte"
  if (/^(muda|mudar|altera|alterar|troca|trocar|categoria|e|era|coloca em|para|pra)\b/.test(norm) && !/\d/.test(norm)) {
    const category = findCategoryByName(text, last.tx.type);
    if (category) {
      if (isGroup && last.tx.installmentGroupId) {
        await updateInstallmentGroupCategory(uid, last.tx.installmentGroupId, category);
      } else {
        await updateTransactionFields(uid, last.tx.id, { category });
      }
      const tx = { ...last.tx, category };
      return {
        reply: `✅ ${last.description} foi pra ${getCategoryLabel(category)}. Arrumar a gaveta é fácil, quero ver arrumar o gasto.`,
        receipts: [tx],
        nextState: {
          ...state,
          last: { ...last, tx },
          question: null,
          undo: isGroup ? null : { ...NO_UNDO, restore: [last.tx] },
        },
        mutated: true,
      };
    }
  }

  // "na verdade foi 35", "foi 1.250,90"
  const amount = norm.match(
    /^(?:na verdade|nao,?|errei,?|corrige,?)?\s*(?:era|foi|custou|valor|e)\s+(?:de\s+)?(?:r\$\s*)?(\d[\d.,]*)\s*(?:reais|conto|pila)?$/,
  );
  const cents = amount ? parseCurrencyToCents(amount[1]) : null;
  if (cents) {
    return isGroup
      ? ask("Corrijo só o valor da parcela ou da compra toda?", { kind: "ask_scope_amount", newAmountCents: cents })
      : changeAmount(uid, state, last, cents);
  }

  if (last.tx.type !== "expense" || last.tx.recurrenceId) return null;

  // "foi em 4 vezes", "em 4x"
  const count = norm.match(/^(?:na verdade\s+)?(?:foi\s+)?(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)$/);
  const n = count ? Number(count[1]) : 0;
  if (n >= 2 && n <= MAX_INSTALLMENTS) {
    return saveInstallments(uid, { ...last, category: last.tx.category }, n, last.startsNextMonth);
  }

  // "a primeira parcela é mês que vem"
  if (/primeira parcela|comeca/.test(norm) && saysNextMonth(norm) && !/\d/.test(norm)) {
    if (last.tx.installmentTotal) {
      return saveInstallments(uid, { ...last, category: last.tx.category }, last.tx.installmentTotal, true);
    }
    return ask("Em quantas parcelas?", { kind: "ask_installment_count", startsNextMonth: true });
  }
  return null;
}
