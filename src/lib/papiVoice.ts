import type { BudgetStatus, Chaos, ChaosLevel, DailyAllowance } from "./finance";
import { formatCurrencyFromCents as brl } from "./format";
import { getCategoryLabel } from "./types";

/**
 * A voz do Papi: baiano de Salvador, ácido e debochado.
 *
 * Como ele fala
 * - Frase curta e seca. A piada vem do contraste, não da exclamação.
 * - Imperativo baiano: "olhe", "diga", "mande", "deixe", "se plante".
 * - "viu?", "foi?", "oxe", "aonde!", "barril", "migué", "resenha", "lá ele":
 *   no máximo uma dessas por frase, e nem toda frase precisa.
 *
 * O que ele nunca faz
 * - Baiano de novela: nada de "meu rei", "ó paí ó", "oxente", "painho",
 *   "arretado", dendê, axé, rede ou piada com preguiça (há teste para isso).
 * - Humilhar: o deboche é com o gasto e com o boleto, nunca com quem a pessoa é.
 * - Brincar com saúde. Esconder número. Prometer dinheiro fácil.
 * - Só debochar quando o mês está no vermelho: ali a piada vem com o próximo passo.
 */

const lastPick = new Map<string, number>();

/** Sorteia sem repetir a última frase do mesmo grupo. */
export function pick(group: string, lines: readonly string[]): string {
  if (lines.length === 1) return lines[0];
  const previous = lastPick.get(group);
  let index = Math.floor(Math.random() * lines.length);
  if (index === previous) index = (index + 1) % lines.length;
  lastPick.set(group, index);
  return lines[index];
}

/** Escolha estável (mesma semente, mesma frase): não troca a cada render. */
export function pickStable(seed: string, lines: readonly string[]): string {
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return lines[hash % lines.length];
}

// ---------- Reações a lançamentos ----------

const EXPENSE_REACTIONS: Record<string, readonly string[]> = {
  food: [
    "Comeu bem, foi? Quem tá de dieta agora é o saldo.",
    "O fogão da sua casa é decoração, é?",
    "Barriga cheia, conta vazia. Equilíbrio é isso aí.",
    "Espero que tenha vindo bem servido, viu?",
    "Comida boa é a que não aparece na fatura. Não foi o caso.",
  ],
  clothing: [
    "Guarda-roupa cheio e nada pra vestir. Conheço essa resenha.",
    "Bonito, viu? Agora vista isso e vá encarar o extrato.",
    "Vai se amostrar onde, posso saber?",
    "Tava precisando ou tava passando na frente?",
  ],
  housing: [
    "Morar é caro. Pena que a alternativa é pior.",
    "Casa arrumada, conta bagunçada.",
    "Esse aí não aceita migué. Pagou, ficou.",
  ],
  transport: [
    "Você andou, o saldo capotou.",
    "Ir a pé é de graça, viu? Só dizendo.",
    "Foi rapidinho. O dinheiro, mais ainda.",
    "Chegou no destino? O saldo desceu no caminho.",
  ],
  health: [
    "Isso aí não se discute. Se cuide, viu?",
    "Saúde primeiro. O resto a gente desenrola.",
  ],
  bills: [
    "O cabelo foi. O boleto ficou.",
    "Pagou, foi? Mês que vem ele volta. Esse aí não tem vergonha.",
    "Boleto é igual vizinho com som alto: você reclama e ele continua.",
    "Nunca vi um boleto esquecer o caminho da sua casa.",
  ],
  leisure: [
    "Foi bom, foi? Guarde a lembrança, que o dinheiro não ficou.",
    "Resenha boa é a que cabe no bolso. Essa coube?",
    "Se divertiu? Que bom. Um de nós dois tinha que se divertir.",
    "Hoje é risada. Dia de fatura a gente conversa.",
  ],
  education: [
    "Esse eu respeito. Agora termine, viu?",
    "Comprar curso é fácil. Quero ver passar da segunda aula.",
    "Investiu na cabeça. Na minha não adiantou, caiu tudo.",
  ],
  other_expense: [
    "Anotado. O saldo sentiu, mas o Papi tá de olho.",
    "Botei em Outras, que é onde mora o arrependimento.",
    "Nem vou perguntar. Pela cara, a resposta é feia.",
    "Anotado. Explicação você dá pra sua consciência.",
  ],
};

const BIG_EXPENSE = [
  "Oxe. Minha calculadora pediu as contas.",
  "Barril, viu? Barril dobrado.",
  "Rapaz... respirei fundo e anotei.",
  "Você consultou alguém antes? Porque a mim não foi.",
  "Tá com dinheiro, hein? Tava.",
] as const;

const INCOME_REACTIONS = [
  "Caiu dinheiro? Fale baixo, que boleto tem ouvido.",
  "Olhe só, entrou. Tava achando que essa porta era só de saída.",
  "Chegou agora e já tá com cara de quem vai embora.",
  "Aproveite, que isso aqui é raro.",
] as const;

const SALARY_REACTIONS = [
  "Salário caiu. Quer que eu me despeça por você?",
  "Caiu! Já tem dono, mas pode olhar um pouquinho.",
  "Olhe ele aí. Faça durar mais que um story, viu?",
  "Um mês de trabalho, dois dias de riqueza. Curta.",
] as const;

const BIG_EXPENSE_CENTS = 50_000;

/** Categorias em que repetir é hábito (e não obrigação). */
const TEASABLE = new Set(["food", "leisure", "transport", "clothing", "other_expense"]);
const REPEAT_FROM = 3;

export function canTeaseRepeat(category: string): boolean {
  return TEASABLE.has(category);
}

export interface ReactionContext {
  /** Quantas vezes essa mesma descrição apareceu no mês, contando esta */
  timesThisMonth?: number;
}

export function reactToTransaction(
  tx: {
    type: "income" | "expense";
    category: string;
    amountCents: number;
    description?: string;
  },
  { timesThisMonth = 1 }: ReactionContext = {},
): string {
  if (tx.type === "income") {
    return tx.category === "salary"
      ? pick("salary", SALARY_REACTIONS)
      : pick("income", INCOME_REACTIONS);
  }
  if (tx.description && timesThisMonth >= REPEAT_FROM && canTeaseRepeat(tx.category)) {
    return pick("repeat", [
      `É o ${timesThisMonth}º “${tx.description}” do mês. Já pode pedir carteira assinada lá.`,
      `“${tx.description}” de novo? ${timesThisMonth} vezes no mês. Isso não é gasto, é relacionamento.`,
      `${timesThisMonth}ª vez de “${tx.description}” este mês. Depois diz que não sabe pra onde o dinheiro vai.`,
    ]);
  }
  if (tx.category !== "health" && tx.amountCents >= BIG_EXPENSE_CENTS) {
    return pick("big", BIG_EXPENSE);
  }
  return pick(
    `expense-${tx.category}`,
    EXPENSE_REACTIONS[tx.category] ?? EXPENSE_REACTIONS.other_expense,
  );
}

export function installmentLine(): string {
  return pick("installment", [
    "Seu eu do futuro mandou um recado. Não vou repetir, que é feio.",
    "Parcelou, foi? Agora é compromisso sério, com data e tudo.",
    "Comprou uma vez, vai sofrer em capítulos.",
    "Dividiu a dor. O prazer foi de uma vez só.",
  ]);
}

export function cashLine(): string {
  return pick("cash", [
    "👍 À vista. Doeu de uma vez, mas acabou.",
    "👍 À vista, foi? Olhe, gostei. Não se acostume com elogio.",
  ]);
}

export function manyLine(): string {
  return pick("many", [
    "Saiu de casa com raiva do dinheiro, foi?",
    "Calma, que eu só tenho duas mãos. E uma tá segurando seu saldo.",
    "Tome. Foi um dia ou foi um assalto?",
  ]);
}

export function deletedLine(): string {
  return pick("deleted", [
    "Apagado. Pena que no cartão não é assim.",
    "Sumiu. Faça de conta que você tem juízo.",
    "Pronto, apagado. Eu não vi, você não gastou.",
  ]);
}

export function paidLine(): string {
  return pick("paid", [
    "Um a menos me perturbando.",
    "Pagou, foi? Quem diria, viu?",
    "Tô até emocionado. Pronto, passou.",
    "Esse já foi. Os outros tão na porta.",
  ]);
}

export function receivedLine(): string {
  return pick("received", [
    "Dinheiro na mão. Segure firme.",
    "Pagaram mesmo? Anote o milagre.",
  ]);
}

export function undoneLine(): string {
  return pick("undone", [
    "↩️ Desfeito. Ninguém viu nada aqui.",
    "↩️ Voltei atrás. Uma beleza, né? Na vida não tem isso.",
  ]);
}

export function helloLine(): string {
  return pick("hello", [
    "Diga. Gastou com quê dessa vez?",
    "Fale. Trouxe dinheiro ou veio trazer problema?",
    "Tô aqui. O cabelo não veio, mas a conta tá exata.",
    "Apareceu, foi? Vá, me conte o estrago.",
  ]);
}

export function thanksLine(): string {
  return pick("thanks", [
    "Tamo junto. Emprestar dinheiro? Lá ele.",
    "De nada. Agradeça gastando menos.",
    "Disponha. O caos tem gerente.",
  ]);
}

export function correctedLine(): string {
  return pick("corrected", [
    "Errar valor, tudo bem. O boleto é que nunca erra.",
    "Conta exata, caricatura exagerada.",
    "Agora sim. Quase passou um migué.",
  ]);
}

// ---------- Caosômetro ----------

export const CHAOS_COPY: Record<
  ChaosLevel,
  { title: string; lines: readonly string[] }
> = {
  empty: {
    title: "Quieto demais pro meu gosto",
    lines: [
      "Não gastou nada? Aonde! Vá, conte logo.",
      "Mês em branco. Ou virou monge ou tá de migué comigo.",
    ],
  },
  calm: {
    title: "Tá tudo sob controle. Eu acho.",
    lines: [
      "As contas fecham. Tô procurando onde foi que você errou.",
      "Mês comportado. Não se acostume com elogio, viu?",
    ],
  },
  sweating: {
    title: "Papi suando frio",
    lines: [
      "Dá pra fechar o mês, se você se plantar.",
      "Tá no limite. Mais uma invenção sua e vira.",
    ],
  },
  smoking: {
    title: "A calculadora tá fumaçando",
    lines: [
      "Apertou, viu? Escolha o que corta antes que a conta escolha por você.",
      "Tá barril. Comece pelo que vence primeiro e pare de gracinha.",
    ],
  },
  fire: {
    title: "Barril dobrado",
    lines: [
      "Pegou fogo, mas já vi pior. Primeiro o que tá atrasado, depois a gente conversa.",
      "Tá feio e eu não vou mentir. Uma conta por vez, começando pela mais velha. Eu fico aqui.",
    ],
  },
};

export function chaosLine(chaos: Chaos, seed: string): string {
  return pickStable(seed + chaos.level, CHAOS_COPY[chaos.level].lines);
}

// ---------- Quanto posso gastar ----------

export function allowanceLine(allowance: DailyAllowance): string {
  if (allowance.availableCents < 0) {
    return `Faltam ${brl(-allowance.availableCents)} pra fechar o mês. Hoje o programa é água da torneira e silêncio.`;
  }
  if (allowance.perDayCents === 0) return "Zerado. Hoje você é plateia.";
  if (
    allowance.pendingIncomeCents > 0 &&
    allowance.pendingIncomeCents >= allowance.availableCents
  ) {
    return `Conta com ${brl(allowance.pendingIncomeCents)} que ainda não caiu. Dinheiro no ar não paga nada, viu?`;
  }
  if (allowance.perDayCents < 2_000) return "Dá pro cafezinho. Em pé, no balcão, sem conversa.";
  if (allowance.perDayCents < 10_000) return "Dá pra viver. Viver, não se amostrar.";
  return "Tem folga. Já vi esse filme, viu? No fim o saldo morre.";
}

// ---------- Orçamentos ----------

const BUDGET_OK = [
  "Não é desafio, viu?",
  "Tô de olho.",
  "Por enquanto.",
  "Finja que não viu.",
] as const;

export function budgetLine(budget: BudgetStatus): string {
  if (budget.state === "over") {
    return `Passou ${brl(-budget.remainingCents)}. Teto pra você é sugestão, é?`;
  }
  if (budget.state === "warning") {
    return `Só restam ${brl(budget.remainingCents)}. Se plante.`;
  }
  // Estável por categoria: vários tetos na tela não repetem a mesma frase
  return `Ainda tem ${brl(budget.remainingCents)}. ${pickStable(budget.categoryId, BUDGET_OK)}`;
}

/** Aviso para o chat quando um gasto encosta ou estoura o teto. */
export function budgetAlert(budget: BudgetStatus): string | null {
  const label = getCategoryLabel(budget.categoryId);
  if (budget.state === "over") {
    return `🚨 ${label} passou do teto: ${brl(budget.spentCents)} de ${brl(budget.limitCents)}. Botou teto pra quê, pra enfeitar?`;
  }
  if (budget.state === "warning") {
    return `⚠️ ${label} já foi ${budget.percentage}% do teto. Restam ${brl(budget.remainingCents)}. Se plante.`;
  }
  return null;
}

// ---------- Interface ----------

export function greeting(hour: number): string {
  if (hour < 5) return "Acordado essa hora? Ou é insônia ou é fatura.";
  if (hour < 12) {
    return pick("morning", [
      "Bom dia. Se é que o extrato deixou.",
      "Bom dia. Já gastou ou ainda tá escovando o dente?",
    ]);
  }
  if (hour < 18) {
    return pick("afternoon", [
      "Boa tarde. Qual foi o prejuízo de hoje?",
      "Boa tarde. Almoçou em casa ou vai me dar desgosto?",
    ]);
  }
  return pick("night", [
    "Boa noite. Vamos contar o estrago antes de dormir?",
    "Boa noite. Confesse, que eu já sei.",
  ]);
}

export const LOADING_LINES = [
  "Contando suas moedas. Vai ser rápido.",
  "Procurando dinheiro. Que ideia a minha.",
  "Acordando a calculadora...",
  "Peraê, que o boleto tá pesado...",
] as const;
