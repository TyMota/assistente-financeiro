import { CATEGORIES, INVESTMENT_CATEGORY_ID, type CategoryOption, type TransactionType } from "./types";
import { getStore } from "./store";

const ICONS = new Set(["Utensils", "Shirt", "Home", "Car", "HeartPulse", "Receipt", "Gamepad2", "BookOpen", "Briefcase", "Laptop", "TrendingUp", "CircleDollarSign", "ShoppingBag", "Plane", "Baby", "PawPrint", "MoreHorizontal"]);
const COLORS = new Set(["#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16", "#22c55e", "#10b981", "#14b8a6", "#06b6d4", "#0ea5e9", "#3b82f6", "#6366f1", "#8b5cf6", "#a855f7", "#d946ef", "#ec4899", "#64748b"]);

export async function listCategories(uid: string) { return getStore().listCategories(uid); }

export async function saveCategory(uid: string, input: Omit<CategoryOption, "id">, id?: string) {
  if (id === INVESTMENT_CATEGORY_ID) throw new Error("A categoria Investimento é especial e não pode ser alterada.");
  const name = input.label.trim();
  if (name.length < 2 || name.length > 40) throw new Error("Use um nome entre 2 e 40 caracteres.");
  if (!COLORS.has(input.color ?? "")) throw new Error("Escolha uma cor da paleta.");
  if (!ICONS.has(input.icon ?? "")) throw new Error("Escolha um ícone disponível.");
  const store = getStore();
  const all = await store.listCategories(uid);
  if (all.some((c) => c.type === input.type && c.label.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR") && c.id !== id)) throw new Error("Já existe uma categoria com esse nome.");
  if (id && CATEGORIES.some((c) => c.id === id)) {
    await store.saveCategory(uid, { ...input, id, label: name });
  } else {
    await store.saveCategory(uid, { ...input, id: id ?? store.newId(uid), label: name });
  }
}

export async function removeCategory(uid: string, id: string, replacementId?: string) {
  const store = getStore();
  const categories = await store.listCategories(uid);
  const category = categories.find((c) => c.id === id);
  if (!category) throw new Error("Categoria não encontrada.");
  if (CATEGORIES.some((c) => c.id === id)) throw new Error("As categorias padrão não podem ser excluídas.");
  const transactions = await store.listAll(uid);
  const linked = transactions.filter((tx) => tx.category === id);
  const recurrences = await store.listRecurrences(uid);
  const linkedRecurrences = recurrences.filter((r) => r.category === id);
  if ((linked.length || linkedRecurrences.length) && !replacementId) throw new Error("Escolha uma categoria para transferir os lançamentos vinculados.");
  const replacement = replacementId ? categories.find((c) => c.id === replacementId && c.type === category.type && c.id !== id) : undefined;
  if (replacementId && !replacement) throw new Error("A categoria de destino precisa ser diferente e do mesmo tipo.");
  if (replacement) {
    for (let i = 0; i < linked.length; i += 400) {
      const chunk = linked.slice(i, i + 400);
      await store.commit(uid, chunk.map((tx) => ({ kind: "update" as const, id: tx.id, fields: { category: replacement.id } })));
    }
    for (const recurrence of linkedRecurrences) await store.saveRecurrence(uid, { ...recurrence, category: replacement.id });
  }
  await store.deleteCategory(uid, id);
}

export function isCategoryType(type: TransactionType, categoryId: string, categories: CategoryOption[]) {
  return categories.some((category) => category.id === categoryId && category.type === type);
}
