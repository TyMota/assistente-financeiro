import { getStore } from "./store";
import type { InvestmentAsset, InvestmentOperation, InvestmentDividend } from "./types";
import { isValidDateString } from "./format";
import { calculateAccountBalance } from "./finance";
import { isPortfolioQuoteFresh } from "./portfolioQuotes";

export function summarizePortfolio(assets: InvestmentAsset[]) {
  const rows = assets.map((asset) => {
    const invested = Math.round(asset.quantity * asset.averagePriceCents);
    const current = asset.quotePriceCents == null || asset.quoteStatus !== "delayed" || !isPortfolioQuoteFresh(asset.quoteUpdatedAt) ? null : Math.round(asset.quantity * asset.quotePriceCents);
    return { ...asset, investedCents: invested, currentCents: current, profitCents: current == null ? null : current - invested };
  });
  return { rows, investedCents: rows.reduce((sum, item) => sum + item.investedCents, 0), currentCents: rows.reduce((sum, item) => sum + (item.currentCents ?? 0), 0), pricedAssets: rows.filter((item) => item.currentCents != null).length };
}

export function calculatePosition(operations: InvestmentOperation[], assetId: string) {
  let quantity = 0; let costCents = 0; let realizedCents = 0;
  for (const operation of operations.filter((item) => item.assetId === assetId).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    const value = Math.round(operation.quantity * operation.unitPriceCents);
    if (operation.type === "buy") { costCents += value; quantity += operation.quantity; }
    else {
      if (operation.quantity > quantity) throw new Error("A venda excede a posição disponível.");
      const average = quantity ? costCents / quantity : 0;
      realizedCents += value - Math.round(average * operation.quantity);
      costCents -= Math.round(average * operation.quantity); quantity -= operation.quantity;
      if (quantity < 1e-8) { quantity = 0; costCents = 0; }
    }
  }
  return { quantity, costCents, averagePriceCents: quantity ? Math.round(costCents / quantity) : 0, realizedCents };
}

export async function saveInvestmentOperation(uid: string, input: Omit<InvestmentOperation, "id" | "cashTransactionId">) {
  const store = getStore();
  const asset = (await store.listInvestmentAssets(uid)).find((item) => item.id === input.assetId);
  if (!asset) throw new Error("Ativo não encontrado.");
  if (!Number.isFinite(input.quantity) || input.quantity <= 0 || !Number.isSafeInteger(input.unitPriceCents) || input.unitPriceCents <= 0 || !isValidDateString(input.date)) throw new Error("Informe quantidade, preço e data válidos.");
  const accounts = await store.listAccounts(uid);
  const account = accounts.find((item) => item.id === input.accountId);
  if (!account) throw new Error("Selecione uma conta válida.");
  const previous = await store.listInvestmentOperations(uid);
  const position = calculatePosition(previous, asset.id);
  if (input.type === "sell" && input.quantity > position.quantity) throw new Error("A venda excede a posição disponível.");
  const amountCents = Math.round(input.quantity * input.unitPriceCents);
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0) throw new Error("Valor total da operação inválido.");
  if (input.type === "buy" && input.date <= new Date().toISOString().slice(0, 10)) {
    const txs = await store.listAll(uid);
    if (calculateAccountBalance(account, txs, await store.listAccountTransfers(uid)) < amountCents) throw new Error("Saldo insuficiente na conta selecionada.");
  }
  const transactionId = store.newId(uid); const operationId = store.newId(uid);
  const cashTx = { id: transactionId, description: `${input.type === "buy" ? "Compra" : "Venda"} ${asset.ticker}`, amountCents, type: input.type === "buy" ? "expense" as const : "income" as const, category: "investment", date: input.date, status: input.date <= new Date().toISOString().slice(0, 10) ? "paid" as const : "pending" as const, accountId: input.accountId, investmentCashImpact: true };
  const operation: InvestmentOperation = { ...input, id: operationId, ticker: asset.ticker, cashTransactionId: transactionId };
  const nextOperations = [...previous, operation]; const next = calculatePosition(nextOperations, asset.id);
  const updatedAsset = { ...asset, quantity: next.quantity, averagePriceCents: next.averagePriceCents, acquiredAt: nextOperations.filter((item) => item.assetId === asset.id && item.type === "buy").map((item) => item.date).sort()[0] ?? asset.acquiredAt };
  await store.saveInvestmentBundle(uid, operation, updatedAsset, cashTx);
  return operation;
}

export async function deleteInvestmentOperation(uid: string, operationId: string) {
  const store = getStore(); const operations = await store.listInvestmentOperations(uid);
  const operation = operations.find((item) => item.id === operationId);
  if (!operation) throw new Error("Movimentação não encontrada.");
  const remaining = operations.filter((item) => item.id !== operationId);
  const position = calculatePosition(remaining, operation.assetId);
  const asset = (await store.listInvestmentAssets(uid)).find((item) => item.id === operation.assetId);
  if (!asset) throw new Error("Ativo não encontrado.");
  const updatedAsset = { ...asset, quantity: position.quantity, averagePriceCents: position.averagePriceCents, acquiredAt: remaining.filter((item) => item.assetId === asset.id && item.type === "buy").map((item) => item.date).sort()[0] ?? asset.acquiredAt };
  await store.deleteInvestmentBundle(uid, operation.id, operation.cashTransactionId, updatedAsset);
}

export async function updateInvestmentOperation(uid: string, operationId: string, input: Omit<InvestmentOperation, "id" | "cashTransactionId" | "ticker">) {
  const store = getStore(); const operations = await store.listInvestmentOperations(uid); const previous = operations.find((item) => item.id === operationId);
  if (!previous) throw new Error("Movimentação não encontrada.");
  if (!Number.isFinite(input.quantity) || input.quantity <= 0 || !Number.isSafeInteger(input.unitPriceCents) || input.unitPriceCents <= 0 || !isValidDateString(input.date)) throw new Error("Informe quantidade, preço e data válidos.");
  const asset = (await store.listInvestmentAssets(uid)).find((item) => item.id === input.assetId); if (!asset) throw new Error("Ativo não encontrado.");
  const replacement: InvestmentOperation = { ...input, id: previous.id, ticker: asset.ticker, cashTransactionId: previous.cashTransactionId };
  const nextOperations = [...operations.filter((item) => item.id !== previous.id), replacement];
  const amountCents = Math.round(input.quantity * input.unitPriceCents);
  const account = (await store.listAccounts(uid)).find((item) => item.id === input.accountId); if (!account) throw new Error("Selecione uma conta válida.");
  if (input.type === "buy" && input.date <= new Date().toISOString().slice(0, 10)) {
    const txs = (await store.listAll(uid)).filter((item) => item.id !== previous.cashTransactionId);
    if (calculateAccountBalance(account, txs, await store.listAccountTransfers(uid)) < amountCents) throw new Error("Saldo insuficiente na conta selecionada.");
  }
  const cashTx = { id: previous.cashTransactionId, description: `${input.type === "buy" ? "Compra" : "Venda"} ${asset.ticker}`, amountCents, type: input.type === "buy" ? "expense" as const : "income" as const, category: "investment", date: input.date, status: input.date <= new Date().toISOString().slice(0, 10) ? "paid" as const : "pending" as const, accountId: input.accountId, investmentCashImpact: true };
  const affectedIds = new Set([asset.id, previous.assetId]);
  const allAssets = await store.listInvestmentAssets(uid);
  const updatedAssets = [...affectedIds].map((id) => {
    const currentAsset = allAssets.find((item) => item.id === id);
    if (!currentAsset) throw new Error("Ativo não encontrado.");
    const nextPosition = calculatePosition(nextOperations, id);
    return { ...currentAsset, quantity: nextPosition.quantity, averagePriceCents: nextPosition.averagePriceCents,
      acquiredAt: nextOperations.filter((item) => item.assetId === id && item.type === "buy").map((item) => item.date).sort()[0] ?? currentAsset.acquiredAt };
  });
  await store.saveInvestmentBundle(uid, replacement, updatedAssets, cashTx);
}

export async function addInvestmentAsset(uid: string, asset: Omit<InvestmentAsset, "id" | "quantity" | "averagePriceCents">) {
  const store = getStore(); const ticker = asset.ticker.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,8}$/.test(ticker) || !asset.name.trim() || !isValidDateString(asset.acquiredAt)) throw new Error("Confira ticker, nome e data de aquisição.");
  if ((await store.listInvestmentAssets(uid)).some((item) => item.ticker === ticker)) throw new Error("Este ativo já está na carteira.");
  const item: InvestmentAsset = { ...asset, ticker, name: asset.name.trim(), id: store.newId(uid), quantity: 0, averagePriceCents: 0 };
  await store.saveInvestmentAsset(uid, item); return item;
}

export async function removeInvestmentAsset(uid: string, assetId: string) {
  const store = getStore();
  if ((await store.listInvestmentOperations(uid)).some((item) => item.assetId === assetId) || (await store.listInvestmentDividends(uid)).some((item) => item.assetId === assetId)) throw new Error("Este ativo tem histórico. Registre uma venda para encerrar a posição e preservar as movimentações.");
  await store.deleteInvestmentAsset(uid, assetId);
}

export async function updateInvestmentAsset(uid: string, assetId: string, fields: Pick<InvestmentAsset, "name" | "type" | "acquiredAt">) {
  const store = getStore(); const asset = (await store.listInvestmentAssets(uid)).find((item) => item.id === assetId);
  if (!asset) throw new Error("Ativo não encontrado.");
  if (!fields.name.trim() || fields.name.trim().length > 100 || !["stock", "fii"].includes(fields.type) || !isValidDateString(fields.acquiredAt)) throw new Error("Confira nome, tipo e data do ativo.");
  await store.saveInvestmentAsset(uid, { ...asset, ...fields, name: fields.name.trim() });
}

export async function addInvestmentDividend(uid: string, input: Omit<InvestmentDividend, "id" | "cashTransactionId" | "ticker">) {
  const store = getStore(); const asset = (await store.listInvestmentAssets(uid)).find((item) => item.id === input.assetId);
  if (!asset || !Number.isSafeInteger(input.amountCents) || input.amountCents <= 0 || !isValidDateString(input.date)) throw new Error("Informe ativo, valor e data válidos.");
  const duplicate = (await store.listInvestmentDividends(uid)).some((item) => item.assetId === input.assetId && item.date === input.date && item.amountCents === input.amountCents);
  if (duplicate) throw new Error("Esse provento já foi registrado.");
  const accounts = await store.listAccounts(uid); if (!accounts.some((item) => item.id === input.accountId)) throw new Error("Selecione uma conta válida.");
  const id = store.newId(uid); const cashId = store.newId(uid);
  const cashTx = { id: cashId, description: `Provento ${asset.ticker}`, amountCents: input.amountCents, type: "income" as const, category: "investments", date: input.date, status: "paid" as const, accountId: input.accountId };
  const dividend = { ...input, ticker: asset.ticker, id, cashTransactionId: cashId };
  await store.saveInvestmentDividendBundle(uid, dividend, cashTx);
  return dividend;
}
