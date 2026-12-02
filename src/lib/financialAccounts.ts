import { getStore } from "./store";
import { getAccountTypeOptions, type FinancialAccount, type FinancialAccountType } from "./types";
import { listAccountTypes } from "./accountTypes";
import { getTodayDateString, isValidDateString } from "./format";
import type { AccountTransfer } from "./types";
import { calculateAccountBalance } from "./finance";

const ACCOUNT_ICONS = new Set(["Wallet", "Landmark", "CreditCard", "Banknote", "PiggyBank", "BriefcaseBusiness", "CircleDollarSign", "Building2"]);

export async function listAccounts(uid: string) {
  return (await getStore().listAccounts(uid)).sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.name.localeCompare(b.name, "pt-BR"));
}

export async function resolveAccountId(uid: string, selectedId?: string): Promise<string> {
  const accounts = await getStore().listAccounts(uid);
  const account = selectedId ? accounts.find((item) => item.id === selectedId) : accounts.find((item) => item.isDefault) ?? accounts[0];
  if (selectedId && !account) throw new Error("A conta selecionada não existe mais.");
  if (!account) throw new Error("Cadastre uma conta em Contas antes de criar movimentações.");
  return account.id;
}

export async function saveAccount(uid: string, input: Omit<FinancialAccount, "id">, id?: string) {
  const name = input.name.trim();
  if (name.length < 2 || name.length > 50) throw new Error("O nome da conta deve ter entre 2 e 50 caracteres.");
  if (!ACCOUNT_ICONS.has(input.icon)) throw new Error("Escolha um ícone disponível.");
  if (!(await listAccountTypes(uid)).some((option) => option.id === input.type)) throw new Error("Escolha um tipo de conta válido.");
  if (!Number.isSafeInteger(input.initialBalanceCents)) throw new Error("Informe um saldo inicial válido.");
  const store = getStore();
  const accounts = await store.listAccounts(uid);
  const accountId = id ?? store.newId(uid);
  if (accounts.some((account) => account.id !== id && account.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) throw new Error("Já existe uma conta com esse nome.");
  await store.saveAccount(uid, { ...input, name, id: accountId, isDefault: input.isDefault || accounts.length === 0 });
}

export async function createAccountTransfer(
  uid: string,
  input: Omit<AccountTransfer, "id" | "status">,
  id?: string,
): Promise<AccountTransfer> {
  if (input.fromAccountId === input.toAccountId) throw new Error("Escolha duas contas diferentes.");
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0) throw new Error("Informe um valor maior que zero.");
  if (!isValidDateString(input.date)) throw new Error("Informe uma data válida.");
  if (input.description.trim().length > 120) throw new Error("A descrição pode ter no máximo 120 caracteres.");
  const store = getStore();
  const accounts = await store.listAccounts(uid);
  const source = accounts.find((account) => account.id === input.fromAccountId);
  const destination = accounts.find((account) => account.id === input.toAccountId);
  if (!source || !destination) throw new Error("Uma das contas selecionadas não existe mais.");
  const [transactions, currentTransfers] = await Promise.all([store.listAll(uid), store.listAccountTransfers(uid)]);
  const remainingTransfers = currentTransfers.filter((transfer) => transfer.id !== id);
  if (input.date <= getTodayDateString()) {
    const available = calculateAccountBalance(source, transactions, remainingTransfers);
    if (available < input.amountCents) throw new Error("Saldo insuficiente na conta de origem.");
  }
  if (id && !currentTransfers.some((transfer) => transfer.id === id)) throw new Error("Transferência não encontrada.");
  const transfer: AccountTransfer = {
    ...input,
    description: input.description.trim() || "Transferência entre contas",
    id: id ?? store.newId(uid),
    status: input.date <= getTodayDateString() ? "paid" : "pending",
    fromAccountName: source.name,
    toAccountName: destination.name,
  };
  await store.saveAccountTransferAtomically(uid, transfer);
  return transfer;
}

export async function deleteAccountTransfer(uid: string, id: string): Promise<void> {
  const store = getStore();
  if (!(await store.listAccountTransfers(uid)).some((item) => item.id === id)) throw new Error("Transferência não encontrada.");
  await store.deleteAccountTransfer(uid, id);
}

export async function listAccountTransfers(uid: string): Promise<AccountTransfer[]> {
  const today = getTodayDateString();
  return (await getStore().listAccountTransfers(uid))
    .map((transfer) => ({ ...transfer, status: transfer.date <= today ? "paid" as const : "pending" as const }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export async function deleteAccount(uid: string, id: string, replacementId?: string) {
  const store = getStore();
  const accounts = await store.listAccounts(uid);
  const account = accounts.find((item) => item.id === id);
  if (!account) throw new Error("Conta não encontrada.");
  const transactions = (await store.listAll(uid)).filter((item) => item.accountId === id);
  const recurrences = (await store.listRecurrences(uid)).filter((item) => item.accountId === id);
  const transfers = (await store.listAccountTransfers(uid)).filter((item) => item.fromAccountId === id || item.toAccountId === id);
  const linkedCards = (await store.listCreditCards(uid)).filter((card) => card.paymentAccountId === id);
  if ((transactions.length || recurrences.length || transfers.length || linkedCards.length || account.initialBalanceCents !== 0) && !replacementId) throw new Error("Transfira o saldo inicial, as movimentações e os cartões vinculados para outra conta antes de excluir.");
  const replacement = replacementId ? accounts.find((item) => item.id === replacementId && item.id !== id) : undefined;
  if (replacementId && !replacement) throw new Error("Escolha outra conta válida para receber as movimentações.");
  if (replacement) {
    for (let start = 0; start < transactions.length; start += 400) {
      await store.commit(uid, transactions.slice(start, start + 400).map((tx) => ({ kind: "update" as const, id: tx.id, fields: { accountId: replacement.id } })));
    }
    for (const recurrence of recurrences) await store.saveRecurrence(uid, { ...recurrence, accountId: replacement.id });
    for (const transfer of transfers) await store.saveAccountTransfer(uid, {
      ...transfer,
      fromAccountId: transfer.fromAccountId === id ? replacement.id : transfer.fromAccountId,
      toAccountId: transfer.toAccountId === id ? replacement.id : transfer.toAccountId,
    });
    for (const card of linkedCards) await store.saveCreditCard(uid, { ...card, paymentAccountId: replacement.id });
    await store.saveAccount(uid, {
      ...replacement,
      initialBalanceCents: replacement.initialBalanceCents + account.initialBalanceCents,
      isDefault: account.isDefault || replacement.isDefault,
    });
  } else if (account.isDefault) {
    const next = accounts.find((item) => item.id !== id);
    if (next) await store.saveAccount(uid, { ...next, isDefault: true });
  }
  await store.deleteAccount(uid, id);
}

export const accountTypeLabel = (type: FinancialAccountType) => getAccountTypeOptions().find((item) => item.id === type)?.label ?? "Tipo removido";
