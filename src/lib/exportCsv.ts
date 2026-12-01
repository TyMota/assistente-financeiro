import { centsToInputString, formatDateBR } from "./format";
import { getCategoryLabel, Transaction } from "./types";

/**
 * Protege a planilha: texto que começa com = + - @ viraria fórmula no Excel.
 * Aspas são duplicadas conforme o padrão CSV.
 */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV no formato do Excel brasileiro: ponto e vírgula e vírgula decimal. */
export function toCsv(transactions: Transaction[]): string {
  const header = ["Data", "Descrição", "Tipo", "Categoria", "Valor", "Status", "Parcela"];
  const rows = transactions.map((t) => [
    formatDateBR(t.date),
    csvCell(t.description),
    t.type === "income" ? "Receita" : "Despesa",
    csvCell(getCategoryLabel(t.category)),
    `${t.type === "expense" ? "-" : ""}${centsToInputString(t.amountCents).replace(/\./g, "")}`,
    t.status === "paid" ? (t.type === "income" ? "Recebido" : "Pago") : "Pendente",
    t.installmentTotal ? `${t.installmentIndex} de ${t.installmentTotal}` : "",
  ]);
  return [header, ...rows].map((r) => r.join(";")).join("\r\n");
}

export function downloadCsv(transactions: Transaction[], filename: string): void {
  // BOM para o Excel reconhecer os acentos
  const blob = new Blob(["﻿", toCsv(transactions)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
