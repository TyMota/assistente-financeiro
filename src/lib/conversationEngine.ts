import { formatCurrencyFromCents, parseCurrencyToCents } from "./format";
import {
  findCategoryByName,
  normalizeText,
  parseNaturalTransaction,
  splitInstallments,
} from "./naturalParser";
import {
  createInstallmentTransactions,
  createTransaction,
  deleteInstallmentGroup,
  deleteTransaction,
  updateInstallmentGroupCategory,
  updateTransactionFields,
} from "./transactions";
import { getCategoryLabel, TransactionType } from "./types";

export interface TrackedTransaction {
  id: string;
  description: string;
  amountCents: number;
  type: TransactionType;
  category: string;
  date: string;
  installmentGroupId?: string;
  installmentTotal?: number;
  totalPurchaseCents?: number;
}

export type PendingQuestion =
  | {
      kind: "ask_if_installment";
      target: TrackedTransaction;
      startsNextMonth?: boolean;
    }
  | {
      kind: "ask_installment_count";
      target: TrackedTransaction;
      startsNextMonth?: boolean;
    }
  | {
      kind: "ask_scope_amount";
      target: TrackedTransaction;
      newAmountCents: number;
    }
  | {
      kind: "ask_scope_delete";
      target: TrackedTransaction;
    };

export interface ConversationState {
  lastTransaction: TrackedTransaction | null;
  pendingQuestion: PendingQuestion | null;
}

export interface EngineResult {
  reply: string;
  nextState: ConversationState;
  mutated: boolean;
}

function isAffirmative(norm: string): boolean {
  return /^(sim|s|foi|parcelada|parcelado|isso|claro|aham)$/.test(norm.trim());
}

function isNegative(norm: string): boolean {
  return /^(nao|n|a vista|avista|nao foi|nenhuma)$/.test(norm.trim());
}

function extractStandaloneCount(norm: string): number | null {
  const match = norm.match(
    /^(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)?$/i,
  );
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 2 && n <= 48 ? n : null;
}

function formatInstallmentSummary(
  totalCents: number,
  count: number,
  startsNextMonth: boolean,
): string {
  const parts = splitInstallments(totalCents, count);
  const firstPart = formatCurrencyFromCents(parts[0]);
  const totalStr = formatCurrencyFromCents(totalCents);
  const when = startsNextMonth
    ? "começando no próximo mês"
    : "começando neste mês";
  return `✅ Compra de ${totalStr} dividida em ${count}x de ${firstPart}, ${when}.`;
}

export async function processAssistantMessage(params: {
  uid: string;
  rawText: string;
  state: ConversationState;
}): Promise<EngineResult> {
  const { uid, rawText, state } = params;
  const text = rawText.trim();
  const norm = normalizeText(text);

  if (!text) {
    return {
      reply: "Digite ou fale um lançamento, como: \"Pastel 5\".",
      nextState: state,
      mutated: false,
    };
  }

  // 1. Resolver pergunta pendente se a resposta combinar com ela
  if (state.pendingQuestion) {
    const pq = state.pendingQuestion;

    if (pq.kind === "ask_if_installment") {
      if (isNegative(norm)) {
        return {
          reply: "👍 Mantido à vista.",
          nextState: { ...state, pendingQuestion: null },
          mutated: false,
        };
      }
      if (isAffirmative(norm)) {
        return {
          reply: "Em quantas parcelas?",
          nextState: {
            ...state,
            pendingQuestion: {
              kind: "ask_installment_count",
              target: pq.target,
              startsNextMonth: pq.startsNextMonth,
            },
          },
          mutated: false,
        };
      }
      const directCount = extractStandaloneCount(norm);
      if (directCount) {
        const startsNextMonth =
          pq.startsNextMonth || norm.includes("mes que vem");
        const created = await createInstallmentTransactions(uid, {
          description: pq.target.description,
          totalCents: pq.target.amountCents,
          category: pq.target.category,
          baseDate: pq.target.date,
          count: directCount,
          startsNextMonth,
          replaceSingleId: pq.target.id,
        });
        return {
          reply: formatInstallmentSummary(
            pq.target.amountCents,
            directCount,
            startsNextMonth,
          ),
          nextState: {
            lastTransaction: {
              ...pq.target,
              id: created.firstId,
              installmentGroupId: created.groupId,
              installmentTotal: directCount,
              totalPurchaseCents: pq.target.amountCents,
            },
            pendingQuestion: null,
          },
          mutated: true,
        };
      }
    }

    if (pq.kind === "ask_installment_count") {
      if (isNegative(norm)) {
        return {
          reply: "👍 Mantido à vista.",
          nextState: { ...state, pendingQuestion: null },
          mutated: false,
        };
      }
      const count = extractStandaloneCount(norm);
      if (count) {
        const startsNextMonth =
          pq.startsNextMonth || norm.includes("mes que vem");
        const created = await createInstallmentTransactions(uid, {
          description: pq.target.description,
          totalCents: pq.target.amountCents,
          category: pq.target.category,
          baseDate: pq.target.date,
          count,
          startsNextMonth,
          replaceSingleId: pq.target.id,
        });
        return {
          reply: formatInstallmentSummary(
            pq.target.amountCents,
            count,
            startsNextMonth,
          ),
          nextState: {
            lastTransaction: {
              ...pq.target,
              id: created.firstId,
              installmentGroupId: created.groupId,
              installmentTotal: count,
              totalPurchaseCents: pq.target.amountCents,
            },
            pendingQuestion: null,
          },
          mutated: true,
        };
      }
    }

    if (pq.kind === "ask_scope_amount") {
      if (norm.includes("parcela")) {
        await updateTransactionFields(uid, pq.target.id, {
          amountCents: pq.newAmountCents,
        });
        return {
          reply: `✅ Valor da parcela atualizado para ${formatCurrencyFromCents(pq.newAmountCents)}.`,
          nextState: {
            lastTransaction: { ...pq.target, amountCents: pq.newAmountCents },
            pendingQuestion: null,
          },
          mutated: true,
        };
      }
      if (
        norm.includes("compra") ||
        norm.includes("total") ||
        norm.includes("tudo") ||
        norm.includes("completa")
      ) {
        const count = pq.target.installmentTotal ?? 2;
        const created = await createInstallmentTransactions(uid, {
          description: pq.target.description,
          totalCents: pq.newAmountCents,
          category: pq.target.category,
          baseDate: pq.target.date,
          count,
          replaceGroupId: pq.target.installmentGroupId,
        });
        return {
          reply: formatInstallmentSummary(pq.newAmountCents, count, false),
          nextState: {
            lastTransaction: {
              ...pq.target,
              id: created.firstId,
              installmentGroupId: created.groupId,
              totalPurchaseCents: pq.newAmountCents,
            },
            pendingQuestion: null,
          },
          mutated: true,
        };
      }
    }

    if (pq.kind === "ask_scope_delete") {
      if (norm.includes("parcela")) {
        await deleteTransaction(uid, pq.target.id);
        return {
          reply: "🗑️ Parcela excluída.",
          nextState: { lastTransaction: null, pendingQuestion: null },
          mutated: true,
        };
      }
      if (
        norm.includes("compra") ||
        norm.includes("tudo") ||
        norm.includes("completa") ||
        isAffirmative(norm)
      ) {
        if (pq.target.installmentGroupId) {
          await deleteInstallmentGroup(uid, pq.target.installmentGroupId);
        } else {
          await deleteTransaction(uid, pq.target.id);
        }
        return {
          reply: "🗑️ Compra e todas as parcelas excluídas.",
          nextState: { lastTransaction: null, pendingQuestion: null },
          mutated: true,
        };
      }
    }
  }

  // 2. Correções sobre o último lançamento
  const last = state.lastTransaction;

  // 2a. Excluir último lançamento
  if (
    last &&
    /^(exclui|excluir|apaga|apagar|deleta|deletar|remove|remover)\b/.test(norm)
  ) {
    if (last.installmentGroupId) {
      if (norm.includes("parcela")) {
        await deleteTransaction(uid, last.id);
        return {
          reply: "🗑️ Parcela excluída.",
          nextState: { lastTransaction: null, pendingQuestion: null },
          mutated: true,
        };
      }
      if (
        norm.includes("compra") ||
        norm.includes("tudo") ||
        norm.includes("completa")
      ) {
        await deleteInstallmentGroup(uid, last.installmentGroupId);
        return {
          reply: "🗑️ Compra e todas as parcelas excluídas.",
          nextState: { lastTransaction: null, pendingQuestion: null },
          mutated: true,
        };
      }
      return {
        reply:
          "Essa compra é parcelada. Quer excluir só uma parcela ou a compra completa?",
        nextState: {
          ...state,
          pendingQuestion: { kind: "ask_scope_delete", target: last },
        },
        mutated: false,
      };
    }

    await deleteTransaction(uid, last.id);
    return {
      reply: `🗑️ Lançamento "${last.description}" excluído.`,
      nextState: { lastTransaction: null, pendingQuestion: null },
      mutated: true,
    };
  }

  // 2b. Mudar categoria ("Muda para Alimentação", "Categoria Transporte")
  if (
    last &&
    (/\b(muda|mudar|altera|alterar|troca|trocar|categoria)\b/.test(norm) ||
      /^para\s+/.test(norm))
  ) {
    const newCat = findCategoryByName(text, last.type);
    if (newCat) {
      if (last.installmentGroupId) {
        await updateInstallmentGroupCategory(
          uid,
          last.installmentGroupId,
          newCat,
        );
      } else {
        await updateTransactionFields(uid, last.id, { category: newCat });
      }
      return {
        reply: `✅ Categoria alterada para ${getCategoryLabel(newCat)}.`,
        nextState: {
          lastTransaction: { ...last, category: newCat },
          pendingQuestion: null,
        },
        mutated: true,
      };
    }
  }

  // 2c. Alterar valor ("Na verdade foi 35", "Foi 35 reais")
  const amountCorrectionMatch = norm.match(
    /^(?:na verdade\s+)?(?:era|foi|custou|valor)\s+(?:de\s+)?(?:r\$\s*)?(\d{1,3}(?:\.\d{3})*,\d{1,2}|\d+(?:[.,]\d{1,2})?)\s*(?:reais)?$/,
  );
  if (last && amountCorrectionMatch) {
    const newCents = parseCurrencyToCents(amountCorrectionMatch[1]);
    if (newCents) {
      if (last.installmentGroupId) {
        return {
          reply:
            "Você quer alterar o valor só da parcela ou da compra completa?",
          nextState: {
            ...state,
            pendingQuestion: {
              kind: "ask_scope_amount",
              target: last,
              newAmountCents: newCents,
            },
          },
          mutated: false,
        };
      }
      await updateTransactionFields(uid, last.id, { amountCents: newCents });
      return {
        reply: `✅ Valor atualizado para ${formatCurrencyFromCents(newCents)}.`,
        nextState: {
          lastTransaction: { ...last, amountCents: newCents },
          pendingQuestion: null,
        },
        mutated: true,
      };
    }
  }

  // 2d. Alterar parcelamento ("Foi em 4 vezes", "Em 4x")
  const installmentCorrectionMatch = norm.match(
    /^(?:na verdade\s+)?(?:foi\s+)?(?:em\s+)?(\d{1,2})\s*(?:x|vezes|parcelas?)$/,
  );
  if (last && installmentCorrectionMatch) {
    const count = Number(installmentCorrectionMatch[1]);
    if (count >= 2 && count <= 48) {
      const totalCents = last.totalPurchaseCents ?? last.amountCents;
      const created = await createInstallmentTransactions(uid, {
        description: last.description,
        totalCents,
        category: last.category,
        baseDate: last.date,
        count,
        replaceSingleId: last.installmentGroupId ? undefined : last.id,
        replaceGroupId: last.installmentGroupId,
      });
      return {
        reply: formatInstallmentSummary(totalCents, count, false),
        nextState: {
          lastTransaction: {
            ...last,
            id: created.firstId,
            installmentGroupId: created.groupId,
            installmentTotal: count,
            totalPurchaseCents: totalCents,
          },
          pendingQuestion: null,
        },
        mutated: true,
      };
    }
  }

  // 2e. Alterar início para mês que vem ("A primeira parcela é mês que vem")
  if (
    last &&
    (norm.includes("primeira parcela") || norm.includes("comeca")) &&
    (norm.includes("mes que vem") || norm.includes("proximo mes"))
  ) {
    if (last.installmentGroupId && last.installmentTotal) {
      const totalCents = last.totalPurchaseCents ?? last.amountCents;
      const created = await createInstallmentTransactions(uid, {
        description: last.description,
        totalCents,
        category: last.category,
        baseDate: last.date,
        count: last.installmentTotal,
        startsNextMonth: true,
        replaceGroupId: last.installmentGroupId,
      });
      return {
        reply: formatInstallmentSummary(totalCents, last.installmentTotal, true),
        nextState: {
          lastTransaction: {
            ...last,
            id: created.firstId,
            installmentGroupId: created.groupId,
          },
          pendingQuestion: null,
        },
        mutated: true,
      };
    }
    return {
      reply: "Em quantas parcelas?",
      nextState: {
        ...state,
        pendingQuestion: {
          kind: "ask_installment_count",
          target: last,
          startsNextMonth: true,
        },
      },
      mutated: false,
    };
  }

  // 3. Novo lançamento automático
  const draft = parseNaturalTransaction(text);

  if (draft.amountCents <= 0) {
    return {
      reply:
        "Qual foi o valor? Ex: \"Pastel 5\" ou \"Comprei um tênis por 250\".",
      nextState: { ...state, pendingQuestion: null },
      mutated: false,
    };
  }

  // Caso já venha com parcelamento informado ("Tênis 300 em 3x" ou "Tênis em 3x de 100")
  if (draft.installmentCount && draft.installmentCount >= 2) {
    const created = await createInstallmentTransactions(uid, {
      description: draft.description,
      totalCents: draft.amountCents,
      category: draft.category,
      baseDate: draft.date,
      count: draft.installmentCount,
      startsNextMonth: draft.startsNextMonth,
    });

    const tracked: TrackedTransaction = {
      id: created.firstId,
      description: draft.description,
      amountCents: draft.amountCents,
      type: "expense",
      category: draft.category,
      date: draft.date,
      installmentGroupId: created.groupId,
      installmentTotal: draft.installmentCount,
      totalPurchaseCents: draft.amountCents,
    };

    return {
      reply: formatInstallmentSummary(
        draft.amountCents,
        draft.installmentCount,
        Boolean(draft.startsNextMonth),
      ),
      nextState: { lastTransaction: tracked, pendingQuestion: null },
      mutated: true,
    };
  }

  // Salva imediatamente à vista (receita ou despesa)
  const newId = await createTransaction(uid, {
    description: draft.description,
    amountCents: draft.amountCents,
    type: draft.type,
    category: draft.category,
    date: draft.date,
    status: draft.status,
  });

  const tracked: TrackedTransaction = {
    id: newId,
    description: draft.description,
    amountCents: draft.amountCents,
    type: draft.type,
    category: draft.category,
    date: draft.date,
  };

  const catLabel = getCategoryLabel(draft.category);
  const valueStr = formatCurrencyFromCents(draft.amountCents);
  const descLower = draft.description.toLowerCase();

  // Caso especial: "Tênis 300, primeira parcela mês que vem" (faltou a quantidade)
  if (draft.startsNextMonth && draft.isPurchaseLike) {
    return {
      reply: `✅ Compra de ${valueStr} com ${descLower} salva em ${catLabel}. Em quantas parcelas?`,
      nextState: {
        lastTransaction: tracked,
        pendingQuestion: {
          kind: "ask_installment_count",
          target: tracked,
          startsNextMonth: true,
        },
      },
      mutated: true,
    };
  }

  // Compra acima de R$ 100,00 sem parcelamento informado -> pergunta se foi parcelada
  if (draft.isPurchaseLike && draft.amountCents > 10000) {
    return {
      reply: `✅ Compra de ${valueStr} com ${descLower} salva em ${catLabel}. Foi parcelada?`,
      nextState: {
        lastTransaction: tracked,
        pendingQuestion: {
          kind: "ask_if_installment",
          target: tracked,
        },
      },
      mutated: true,
    };
  }

  const kindLabel = draft.type === "income" ? "Receita" : "Despesa";
  return {
    reply: `✅ ${kindLabel} de ${valueStr} com ${descLower} salva em ${catLabel}.`,
    nextState: { lastTransaction: tracked, pendingQuestion: null },
    mutated: true,
  };
}
