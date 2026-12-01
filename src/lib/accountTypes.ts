import { getStore } from "./store";
import { FINANCIAL_ACCOUNT_TYPES, type AccountTypeOption, type FinancialAccount } from "./types";

const COLOR = /^#[\da-f]{6}$/i;
const ICONS = new Set(["Wallet", "Landmark", "CreditCard", "Banknote", "PiggyBank", "BriefcaseBusiness", "CircleDollarSign", "Building2", "TrendingUp", "ChartNoAxesCombined", "Coins", "Bitcoin", "Gem"]);

export async function listAccountTypes(uid: string): Promise<AccountTypeOption[]> {
  const saved = await getStore().listAccountTypes(uid);
  const byId = new Map(saved.map((item) => [item.id, item]));
  const defaults = FINANCIAL_ACCOUNT_TYPES.flatMap((item) => {
    const override = byId.get(item.id);
    byId.delete(item.id);
    return override?.isDeleted ? [] : [{ ...item, ...override }];
  });
  return [...defaults, ...[...byId.values()].filter((item) => !item.isDeleted)].sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

export async function saveAccountType(uid: string, input: Omit<AccountTypeOption, "id" | "isDeleted">, id?: string): Promise<void> {
  const label = input.label.trim();
  if (label.length < 2 || label.length > 40) throw new Error("O nome do tipo deve ter entre 2 e 40 caracteres.");
  if (!COLOR.test(input.color)) throw new Error("Escolha uma cor hexadecimal válida.");
  if (!ICONS.has(input.icon)) throw new Error("Escolha um ícone disponível.");
  const store = getStore();
  const existing = await listAccountTypes(uid);
  if (existing.some((item) => item.id !== id && item.label.toLocaleLowerCase("pt-BR") === label.toLocaleLowerCase("pt-BR"))) throw new Error("Já existe um tipo de conta com esse nome.");
  await store.saveAccountType(uid, { ...input, label, id: id ?? store.newId(uid), isDeleted: false });
}

export async function deleteAccountType(uid: string, id: string, replacementId?: string): Promise<void> {
  const store = getStore();
  const [types, accounts] = await Promise.all([listAccountTypes(uid), store.listAccounts(uid)]);
  const type = types.find((item) => item.id === id);
  if (!type) throw new Error("Tipo de conta não encontrado.");
  const linked = accounts.filter((account) => account.type === id);
  if (linked.length && !replacementId) throw new Error("Transfira as contas vinculadas para outro tipo antes de excluir.");
  if (replacementId && (!types.some((item) => item.id === replacementId) || replacementId === id)) throw new Error("Escolha outro tipo de conta válido.");
  if (linked.length && replacementId) {
    for (const account of linked) await store.saveAccount(uid, { ...account, type: replacementId });
  }
  if (FINANCIAL_ACCOUNT_TYPES.some((item) => item.id === id)) {
    await store.saveAccountType(uid, { ...type, isDeleted: true });
  } else {
    await store.deleteAccountType(uid, id);
  }
}

export function findAccountType(types: AccountTypeOption[], id: string): AccountTypeOption | undefined {
  return types.find((item) => item.id === id);
}

export function accountsOfType(accounts: FinancialAccount[], id: string): FinancialAccount[] {
  return accounts.filter((account) => account.type === id);
}
