"use client";

import { useEffect, useMemo, useState } from "react";
import { useAccounts, useAppData, useCreditCards } from "@/contexts/AppDataContext";
import { ArrowDownLeft, ArrowUpRight, Check, Clock, Trash2 } from "lucide-react";
import { FormError, MoneyInput, Segmented } from "@/components/ui";
import { getCategoryVisual } from "@/lib/categoryMeta";
import {
  centsToInputString,
  formatCurrencyFromCents,
  getTodayDateString,
  isValidDateString,
  normalizeText,
  parseCurrencyToCents,
  shiftDays,
} from "@/lib/format";
import { parseNaturalTransaction } from "@/lib/naturalParser";
import { splitInstallments, type DeleteScope } from "@/lib/transactions";
import {
  getCategoriesByType,
  MAX_INSTALLMENTS,
  Transaction,
  TransactionInput,
  TransactionStatus,
  TransactionType,
} from "@/lib/types";

export type TransactionPlan =
  | { kind: "once" }
  | { kind: "installments"; count: number; startsNextMonth: boolean }
  | { kind: "monthly" };

interface TransactionFormProps {
  initialData?: Transaction;
  onSubmit: (data: TransactionInput, plan: TransactionPlan) => Promise<void>;
  onDelete?: (scope: DeleteScope) => Promise<void>;
  submitLabel: string;
}

export function TransactionForm({
  initialData,
  onSubmit,
  onDelete,
  submitLabel,
}: TransactionFormProps) {
  useAppData();
  const today = getTodayDateString();
  const isEdit = Boolean(initialData);
  const { data: loadedAccounts } = useAccounts();
  const accounts = useMemo(() => loadedAccounts ?? [], [loadedAccounts]);
  const { data: loadedCards } = useCreditCards();
  const cards = useMemo(() => (loadedCards ?? []).filter((card) => !card.archived || card.id === initialData?.creditCardId), [loadedCards, initialData?.creditCardId]);

  const [type, setType] = useState<TransactionType>(initialData?.type ?? "expense");
  const [description, setDescription] = useState(initialData?.description ?? "");
  const [amountText, setAmountText] = useState(
    initialData ? centsToInputString(initialData.amountCents) : "",
  );
  const [category, setCategory] = useState(initialData?.category ?? "food");
  const [accountId, setAccountId] = useState(initialData?.accountId ?? "");
  const [paymentMethod, setPaymentMethod] = useState(initialData?.creditCardId ? "card" : "account");
  const [creditCardId, setCreditCardId] = useState(initialData?.creditCardId ?? "");
  // Enquanto a pessoa não escolhe, a categoria acompanha a descrição
  const [categoryTouched, setCategoryTouched] = useState(isEdit);
  const [date, setDate] = useState(initialData?.date ?? today);
  const [status, setStatus] = useState<TransactionStatus>(initialData?.status ?? "paid");
  const [statusTouched, setStatusTouched] = useState(isEdit);
  const [planKind, setPlanKind] = useState<TransactionPlan["kind"]>("once");
  const [count, setCount] = useState(3);
  const [startsNextMonth, setStartsNextMonth] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const categories = getCategoriesByType(type);
  const amountCents = parseCurrencyToCents(amountText);

  useEffect(() => {
    if (!accountId && accounts.length) setAccountId(accounts.find((account) => account.isDefault)?.id ?? accounts[0].id);
  }, [accountId, accounts]);

  useEffect(() => {
    if (!creditCardId && cards.length) setCreditCardId(cards.find((card) => card.isDefault)?.id ?? cards[0].id);
  }, [creditCardId, cards]);

  function changeType(next: TransactionType) {
    setType(next);
    if (next === "income") setPaymentMethod("account");
    if (!getCategoriesByType(next).some((c) => c.id === category)) {
      setCategory(getCategoriesByType(next)[0].id);
      setCategoryTouched(false);
    }
    if (next === "income" && planKind === "installments") setPlanKind("once");
  }

  function changeDescription(next: string) {
    setDescription(next);
    if (categoryTouched) return;
    const guess = parseNaturalTransaction(normalizeText(next));
    if (guess.matchedKeyword && guess.type === type) setCategory(guess.category);
  }

  function changeDate(next: string) {
    setDate(next);
    if (!statusTouched || paymentMethod === "card" || initialData?.creditCardId) setStatus(next > today ? "pending" : "paid");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (amountCents === null) {
      setError("Cadê o valor? Tem que ser maior que zero.");
      return;
    }
    if (!description.trim()) {
      setError("Com o quê foi? Diga, que eu não adivinho.");
      return;
    }
    if (!(type === "expense" && paymentMethod === "card") && !accounts.some((account) => account.id === accountId)) {
      setError("Escolha uma conta válida para esta movimentação.");
      return;
    }
    if (type === "expense" && paymentMethod === "card" && !cards.some((card) => card.id === creditCardId)) {
      setError("Escolha um cartão válido para esta compra.");
      return;
    }
    if (!isValidDateString(date)) {
      setError("Essa data não existe, nem aqui nem em lugar nenhum.");
      return;
    }
    if (
      planKind === "installments" &&
      (!Number.isInteger(count) || count < 2 || count > MAX_INSTALLMENTS)
    ) {
      setError(`O parcelamento vai de 2x a ${MAX_INSTALLMENTS}x.`);
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit(
        { description: description.trim(), amountCents, type, category, accountId: type === "expense" && paymentMethod === "card" ? undefined : accountId, creditCardId: type === "expense" && paymentMethod === "card" ? creditCardId : undefined, date, status },
        planKind === "installments"
          ? { kind: "installments", count, startsNextMonth }
          : { kind: planKind },
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não consegui salvar. Tente de novo.");
      setSubmitting(false);
    }
  }

  async function handleDelete(scope: DeleteScope) {
    if (!onDelete) return;
    setSubmitting(true);
    setError(null);
    try {
      await onDelete(scope);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não consegui apagar. Tente de novo.");
      setSubmitting(false);
      setConfirmingDelete(false);
    }
  }

  const parts =
    planKind === "installments" && amountCents && count >= 2 && count <= MAX_INSTALLMENTS
      ? splitInstallments(amountCents, count)
      : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-6" noValidate>
      <Segmented
        label="Tipo"
        value={type}
        onChange={changeType}
        options={[
          { value: "expense", label: "Saiu", icon: <ArrowUpRight className="h-4 w-4 text-bad" aria-hidden /> },
          { value: "income", label: "Entrou", icon: <ArrowDownLeft className="h-4 w-4 text-good" aria-hidden /> },
        ]}
      />

      <div>
        <label htmlFor="tx-amount" className="mb-1.5 block text-sm font-bold">
          {planKind === "installments" ? "Valor total da compra" : "Valor"}
        </label>
        <MoneyInput id="tx-amount" big value={amountText} onChange={setAmountText} autoFocus={!isEdit} />
      </div>

      <div>
        <label htmlFor="tx-description" className="mb-1.5 block text-sm font-bold">
          Com o quê?
        </label>
        <input
          id="tx-description"
          type="text"
          maxLength={100}
          value={description}
          autoComplete="off"
          onChange={(e) => changeDescription(e.target.value)}
          placeholder={type === "income" ? "Ex: salário" : "Ex: mercado"}
          className="field"
        />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-bold">Categoria</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {categories.map((c) => {
            const Icon = getCategoryVisual(c.id).icon;
            const active = c.id === category;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setCategory(c.id);
                  setCategoryTouched(true);
                }}
                className={`flex min-h-12 items-center gap-2.5 rounded-xl border-2 px-3 text-left text-[13px] transition-colors ${
                  active
                    ? "border-navy bg-teal font-bold text-navy"
                    : "border-hair bg-surface hover:border-line"
                }`}
              >
                <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden style={{ color: c.color }} />
                <span className="min-w-0 leading-tight">{c.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      {type === "expense" ? <div>
        <span className="mb-1.5 block text-sm font-bold">Como pagou?</span>
        <Segmented label="Forma de pagamento" value={paymentMethod} onChange={(value) => { setPaymentMethod(value); if (value === "card" && planKind === "monthly") setPlanKind("once"); }} options={[{ value: "account", label: "Conta" }, { value: "card", label: "Cartão de crédito" }]} />
      </div> : null}

      {type === "expense" && paymentMethod === "card" ? <div>
        <label htmlFor="tx-credit-card" className="mb-1.5 block text-sm font-bold">Cartão</label>
        <select id="tx-credit-card" className="field" required value={creditCardId} onChange={(event) => setCreditCardId(event.target.value)}>
          <option value="">Selecione um cartão</option>
          {cards.map((card) => <option key={card.id} value={card.id}>{card.name} · {card.brand}{card.isDefault ? " · Padrão" : ""}</option>)}
        </select>
        {cards.length === 0 ? <p className="mt-1 text-xs text-bad">Cadastre um cartão antes de lançar compras no crédito.</p> : null}
      </div> : <div>
        <label htmlFor="tx-account" className="mb-1.5 block text-sm font-bold">{type === "income" ? "Conta de destino" : "Conta de origem"}</label>
        <select id="tx-account" className="field" required value={accountId} onChange={(event) => setAccountId(event.target.value)}>
          <option value="">Selecione uma conta</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}{account.isDefault ? " · Padrão" : ""}</option>)}
        </select>
        {accounts.length === 0 ? <p className="mt-1 text-xs text-bad">Cadastre uma conta antes de criar movimentações.</p> : null}
      </div>}

      <div>
        <label htmlFor="tx-date" className="mb-1.5 block text-sm font-bold">
          Quando?
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            id="tx-date"
            type="date"
            value={date}
            onChange={(e) => changeDate(e.target.value)}
            className="field !w-auto flex-1"
          />
          {[
            ["Ontem", shiftDays(today, -1)],
            ["Hoje", today],
          ].map(([label, value]) => (
            <button key={label} type="button" className="chip" aria-pressed={date === value} onClick={() => changeDate(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {initialData?.creditCardId ? <p className="rounded-xl bg-inset p-3 text-sm text-ink-2">Compra no cartão: a despesa entra na categoria e o pagamento é controlado na fatura. Alterar a forma de pagamento pode mudar a conta debitada.</p> : null}

      {initialData?.creditCardId ? <p className="text-sm text-ink-2">Situação financeira controlada pela fatura ({status === "paid" ? "compra registrada" : "parcela futura"}).</p> : <div>
        <span className="mb-1.5 block text-sm font-bold">Situação</span>
        <Segmented
          label="Situação"
          value={status}
          onChange={(value) => {
            setStatus(value);
            setStatusTouched(true);
          }}
          options={[
            { value: "paid", label: type === "income" ? "Já caiu" : "Já paguei", icon: <Check className="h-4 w-4" aria-hidden /> },
            { value: "pending", label: type === "income" ? "A receber" : "A pagar", icon: <Clock className="h-4 w-4" aria-hidden /> },
          ]}
        />
      </div>}

      {!isEdit ? (
        <div>
          <span className="mb-1.5 block text-sm font-bold">Repete?</span>
          <Segmented<TransactionPlan["kind"]>
            label="Repetição"
            value={planKind}
            onChange={setPlanKind}
            options={[
              { value: "once", label: "Uma vez" },
              ...(type === "expense" ? [{ value: "installments" as const, label: "Parcelado" }] : []),
              ...(paymentMethod === "card" ? [] : [{ value: "monthly" as const, label: "Todo mês" }]),
            ]}
          />
          {planKind === "installments" ? (
            <div className="mt-3 space-y-3 rounded-xl bg-inset p-4">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="tx-count" className="text-sm">
                  Parcelas
                </label>
                <input
                  id="tx-count"
                  type="number"
                  inputMode="numeric"
                  min={2}
                  max={MAX_INSTALLMENTS}
                  value={count || ""}
                  onChange={(e) => setCount(Math.trunc(Number(e.target.value)))}
                  className="field !w-24"
                />
                {[3, 6, 10, 12].map((n) => (
                  <button key={n} type="button" className="chip" aria-pressed={count === n} onClick={() => setCount(n)}>
                    {n}x
                  </button>
                ))}
              </div>
              <label className="flex min-h-11 items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-[#00aaa6]"
                  checked={startsNextMonth}
                  onChange={(e) => setStartsNextMonth(e.target.checked)}
                />
                A primeira parcela cai só no mês que vem
              </label>
              {parts ? (
                <p className="text-sm">
                  <strong>
                    {count}x de {formatCurrencyFromCents(parts[0])}
                  </strong>
                  {parts.at(-1) !== parts[0]
                    ? `, e a última de ${formatCurrencyFromCents(parts[parts.length - 1])}`
                    : ""}
                  .
                </p>
              ) : null}
            </div>
          ) : null}
          {planKind === "monthly" ? (
            <p className="mt-3 rounded-xl bg-inset p-4 text-sm">
              Todo dia {Number(date.slice(8)) || "?"} eu lanço como pendente e te lembro. Dá pra pausar em Planos.
            </p>
          ) : null}
        </div>
      ) : initialData?.installmentTotal ? (
        <p className="rounded-xl bg-inset p-4 text-sm">
          Parcela {initialData.installmentIndex} de {initialData.installmentTotal}. As mudanças valem só para esta parcela.
        </p>
      ) : initialData?.recurrenceId ? (
        <p className="rounded-xl bg-inset p-4 text-sm">
          Repete todo mês. As mudanças valem só para este mês; para mudar todos, vá em Planos.
        </p>
      ) : null}

      <FormError message={error} />

      <div className="space-y-3">
        <button type="submit" disabled={submitting} className="btn btn-primary w-full">
          {submitting ? "Anotando e julgando..." : submitLabel}
        </button>

        {onDelete && !confirmingDelete ? (
          <button type="button" disabled={submitting} onClick={() => setConfirmingDelete(true)} className="btn btn-ghost w-full">
            <Trash2 className="h-4 w-4" aria-hidden />
            Apagar
          </button>
        ) : null}
        {onDelete && confirmingDelete ? (
          <div className="space-y-2 rounded-xl border-2 border-bad p-4" role="group" aria-label="Confirmar exclusão">
            <p className="text-sm font-bold">
              {initialData?.installmentGroupId ? "Apagar qual parte?" : "Apagar mesmo?"}
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              {(initialData?.installmentGroupId
                ? ([
                    ["one", "Só esta parcela"],
                    ["following", "Esta e as próximas"],
                    ["all", "Todas as parcelas"],
                  ] as const)
                : ([["one", "Apagar"]] as const)
              ).map(([scope, label]) => (
                <button key={scope} type="button" disabled={submitting} onClick={() => handleDelete(scope)} className="btn btn-danger flex-1">
                  {label}
                </button>
              ))}
              <button type="button" disabled={submitting} onClick={() => setConfirmingDelete(false)} className="btn btn-ghost flex-1">
                Deixa quieto
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </form>
  );
}
