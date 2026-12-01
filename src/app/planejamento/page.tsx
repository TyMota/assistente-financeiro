"use client";

import { useEffect, useMemo, useState } from "react";
import { Pause, Pencil, Play, Plus, Repeat, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { FormError, Meter, MoneyInput, SectionTitle, Segmented, Sheet } from "@/components/ui";
import { useAccounts, useAppData, useSettings, useTransactions, useRecurrences } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { getCategoryVisual } from "@/lib/categoryMeta";
import { calculateBudgets, calculateMonthSummary, isBudgetCategory, type BudgetStatus } from "@/lib/finance";
import {
  centsToInputString,
  formatMonthLabel,
  getCurrentMonthKey,
  parseCurrencyToCents,
  shiftMonthKey,
} from "@/lib/format";
import { budgetLine } from "@/lib/papiVoice";
import { createRecurrence, deleteRecurrence, updateRecurrence } from "@/lib/recurrences";
import { setBudget } from "@/lib/settings";
import { getCategoriesByType, getCategoryLabel, Recurrence, TransactionType } from "@/lib/types";

type Tab = "budgets" | "recurrences";

function useSave(onDone: () => void) {
  const { notifyChange } = useAppData();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(action: () => Promise<unknown>, message: string) {
    setSaving(true);
    setError(null);
    try {
      await action();
      notifyChange();
      toast({ message });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não consegui salvar. Tente de novo.");
    } finally {
      setSaving(false);
    }
  }
  return { saving, error, setError, save };
}

// ---------- Tetos ----------

function BudgetForm({
  categoryId,
  limitCents,
  averageCents,
  onDone,
}: {
  categoryId: string;
  limitCents?: number;
  averageCents: number;
  onDone: () => void;
}) {
  const { user } = useAuth();
  const { money } = useAppData();
  const [amount, setAmount] = useState(limitCents ? centsToInputString(limitCents) : "");
  const { saving, error, setError, save } = useSave(onDone);
  const label = getCategoryLabel(categoryId);
  const uid = user!.uid;
  // Sugere 10% abaixo da média, arredondado para dezena
  const suggestion = Math.round((averageCents * 0.9) / 1000) * 1000;

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const cents = parseCurrencyToCents(amount);
        if (!cents) return setError("Qual o valor do teto?");
        void save(() => setBudget(uid, categoryId, cents), `Teto de ${label} no lugar. Vou fingir que acredito.`);
      }}
    >
      <div>
        <label htmlFor="budget-amount" className="mb-1.5 block text-sm font-bold">
          Máximo por mês em {label}
        </label>
        <MoneyInput id="budget-amount" big autoFocus value={amount} onChange={setAmount} />
      </div>
      {averageCents > 0 ? (
        <div className="space-y-2 rounded-xl bg-inset p-4 text-sm">
          <p>
            Sua média nos últimos 3 meses: <strong>{money(averageCents)}</strong>
          </p>
          {suggestion > 0 ? (
            <button type="button" className="chip" onClick={() => setAmount(centsToInputString(suggestion))}>
              Usar {money(suggestion)} (10% a menos)
            </button>
          ) : null}
        </div>
      ) : null}
      <FormError message={error} />
      <button type="submit" disabled={saving} className="btn btn-primary w-full">
        Definir teto
      </button>
      {limitCents ? (
        <button
          type="button"
          disabled={saving}
          className="btn btn-danger w-full"
          onClick={() => void save(() => setBudget(uid, categoryId, null), `Teto de ${label} removido. Agora é no seu juízo.`)}
        >
          Remover teto
        </button>
      ) : null}
    </form>
  );
}

function BudgetsTab() {
  const { money, hideValues } = useAppData();
  const month = getCurrentMonthKey();
  const settings = useSettings();
  const transactions = useTransactions(shiftMonthKey(month, -3), month);
  const [editing, setEditing] = useState<string | null>(null);

  const view = useMemo(() => {
    if (!transactions.data || !settings.data) return null;
    const { budgets } = settings.data;
    const current = calculateMonthSummary(transactions.data.filter((t) => t.date.startsWith(month)));
    const past = calculateMonthSummary(transactions.data.filter((t) => t.date < `${month}-01`));
    const averages = new Map(
      past.expenseByCategory.map((c) => [c.categoryId, Math.round(c.totalCents / 3)]),
    );
    const list = calculateBudgets(current, budgets);
    return {
      budgets,
      averages,
      list,
      free: getCategoriesByType("expense").filter((c) => isBudgetCategory(c.id) && !(c.id in budgets)),
      totalLimit: list.reduce((a, b) => a + b.limitCents, 0),
      totalSpent: list.reduce((a, b) => a + b.spentCents, 0),
    };
  }, [transactions.data, settings.data, month]);

  if (transactions.error || settings.error) {
    return (
      <ErrorState
        message={transactions.error ?? settings.error ?? ""}
        onRetry={() => {
          transactions.reload();
          settings.reload();
        }}
      />
    );
  }
  if (!view) return <LoadingState />;

  const stateText = (b: BudgetStatus) => (hideValues ? `${b.percentage}% usado` : budgetLine(b));

  return (
    <div className="space-y-6">
      {view.list.length === 0 ? (
        <EmptyState
          sticker="fogo"
          title="Sem teto, o dinheiro pega fogo"
          description="Escolha uma categoria aí embaixo e diga o máximo do mês. Com 80% eu aviso. Passou, eu grito."
        />
      ) : (
        <>
          <p className="text-sm text-ink-2">
            {formatMonthLabel(month)}: <strong className="text-ink">{money(view.totalSpent)}</strong> de{" "}
            {money(view.totalLimit)} nas categorias com teto, contando o que está pendente.
          </p>
          <ul className="grid gap-4 sm:grid-cols-2">
            {view.list.map((b) => {
              const Icon = getCategoryVisual(b.categoryId).icon;
              return (
                <li key={b.categoryId} className="card p-5">
                  <div className="flex items-center gap-3">
                    <Icon className="h-5 w-5 shrink-0 text-ink-2" aria-hidden />
                    <h3 className="min-w-0 flex-1 truncate font-bold">{b.label}</h3>
                    <button
                      type="button"
                      className="icon-btn -my-2 -mr-2"
                      aria-label={`Editar teto de ${b.label}`}
                      onClick={() => setEditing(b.categoryId)}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mb-2 mt-2 text-sm tabular-nums text-ink-2">
                    <strong className="text-lg text-ink">{money(b.spentCents)}</strong> de {money(b.limitCents)}
                  </p>
                  <Meter percent={b.percentage} state={b.state} label={`Teto de ${b.label}`} />
                  <p
                    className={`mt-2 text-sm ${
                      b.state === "over" ? "font-bold text-bad" : b.state === "warning" ? "text-warn" : "text-ink-2"
                    }`}
                  >
                    {stateText(b)}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}

      {view.free.length > 0 ? (
        <section>
          <SectionTitle>Colocar teto em</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {view.free.map((c) => {
              const Icon = getCategoryVisual(c.id).icon;
              return (
                <button key={c.id} type="button" className="chip !min-h-11" onClick={() => setEditing(c.id)}>
                  <Icon className="h-4 w-4" aria-hidden />
                  {c.label}
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Teto do mês">
        {editing ? (
          <BudgetForm
            categoryId={editing}
            limitCents={view.budgets[editing]}
            averageCents={view.averages.get(editing) ?? 0}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </Sheet>
    </div>
  );
}

// ---------- Recorrentes ----------

function RecurrenceForm({ initial, onDone }: { initial?: Recurrence; onDone: () => void }) {
  const { user } = useAuth();
  const uid = user!.uid;
  const [type, setType] = useState<TransactionType>(initial?.type ?? "expense");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [amount, setAmount] = useState(initial ? centsToInputString(initial.amountCents) : "");
  const [category, setCategory] = useState(initial?.category ?? "bills");
  const { data: accounts } = useAccounts();
  const [accountId, setAccountId] = useState(initial?.accountId ?? "");
  const [day, setDay] = useState(initial?.dayOfMonth ?? 5);
  const [confirming, setConfirming] = useState(false);
  const { saving, error, setError, save } = useSave(onDone);

  useEffect(() => {
    if (!accountId && accounts?.length) setAccountId(accounts.find((account) => account.isDefault)?.id ?? accounts[0].id);
  }, [accountId, accounts]);

  function changeType(next: TransactionType) {
    setType(next);
    setCategory(next === "expense" ? "bills" : "salary");
  }

  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const amountCents = parseCurrencyToCents(amount);
        if (!description.trim()) return setError("Como se chama essa conta?");
        if (!amountCents) return setError("Qual o valor?");
        if (!Number.isInteger(day) || day < 1 || day > 31) return setError("O dia vai de 1 a 31.");
        if (!accounts?.some((account) => account.id === accountId)) return setError("Cadastre ou escolha uma conta para esta recorrência.");
        const base = { description, amountCents, category, accountId, dayOfMonth: day };
        void save(
          () =>
            initial
              ? updateRecurrence(uid, { ...initial, ...base })
              : createRecurrence(uid, { ...base, type, startMonth: getCurrentMonthKey(), active: true }),
          initial ? "Mudei daqui pra frente. O passado deixe lá." : "Anotado. Todo mês ele bate na porta e eu abro.",
        );
      }}
    >
      {!initial ? (
        <Segmented
          label="Tipo"
          value={type}
          onChange={changeType}
          options={[
            { value: "expense", label: "Sai" },
            { value: "income", label: "Entra" },
          ]}
        />
      ) : null}
      <div>
        <label htmlFor="rec-desc" className="mb-1.5 block text-sm font-bold">Nome</label>
        <input
          id="rec-desc"
          className="field"
          maxLength={100}
          autoComplete="off"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={type === "expense" ? "Ex: aluguel, netflix" : "Ex: salário"}
        />
      </div>
      <div>
        <label htmlFor="rec-account" className="mb-1.5 block text-sm font-bold">{type === "income" ? "Conta de destino" : "Conta de origem"}</label>
        <select id="rec-account" className="field" required value={accountId} onChange={(e) => setAccountId(e.target.value)}>
          <option value="">Selecione uma conta</option>
          {(accounts ?? []).map((account) => <option key={account.id} value={account.id}>{account.name}{account.isDefault ? " · Padrão" : ""}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
        <div>
          <label htmlFor="rec-amount" className="mb-1.5 block text-sm font-bold">Valor</label>
          <MoneyInput id="rec-amount" value={amount} onChange={setAmount} />
        </div>
        <div>
          <label htmlFor="rec-day" className="mb-1.5 block text-sm font-bold">Todo dia</label>
          <input
            id="rec-day"
            type="number"
            inputMode="numeric"
            min={1}
            max={31}
            className="field"
            value={day || ""}
            onChange={(e) => setDay(Math.trunc(Number(e.target.value)))}
          />
        </div>
      </div>
      <div>
        <label htmlFor="rec-cat" className="mb-1.5 block text-sm font-bold">Categoria</label>
        <select id="rec-cat" className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
          {getCategoriesByType(type).map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </div>
      {day > 28 ? <p className="text-xs text-ink-2">Em mês curto, cai no último dia.</p> : null}
      <FormError message={error} />
      <button type="submit" disabled={saving} className="btn btn-primary w-full">
        {initial ? "Salvar" : "Repetir todo mês"}
      </button>
      {initial && !confirming ? (
        <button type="button" className="btn btn-ghost w-full" onClick={() => setConfirming(true)}>
          <Trash2 className="h-4 w-4" aria-hidden />
          Apagar recorrência
        </button>
      ) : null}
      {initial && confirming ? (
        <div className="space-y-3 rounded-xl border-2 border-bad p-4 text-sm">
          <p>Somem as próximas ocorrências pendentes. O que já passou fica no histórico.</p>
          <button
            type="button"
            disabled={saving}
            className="btn btn-danger w-full"
            onClick={() => void save(() => deleteRecurrence(uid, initial.id), "Cancelado. Uma a menos me perturbando.")}
          >
            Apagar mesmo
          </button>
        </div>
      ) : null}
    </form>
  );
}

function RecurrencesTab() {
  const { user } = useAuth();
  const { money } = useAppData();
  const { data, error, loading, reload } = useRecurrences();
  const [editing, setEditing] = useState<Recurrence | "new" | null>(null);
  const { saving, error: saveError, save } = useSave(() => {});

  if (error) return <ErrorState message={error} onRetry={reload} />;
  if (loading || !data) return <LoadingState />;

  const total = (type: TransactionType) =>
    data.filter((r) => r.active && r.type === type && isBudgetCategory(r.category)).reduce((a, r) => a + r.amountCents, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          Todo mês sai <strong className="text-ink">{money(total("expense"))}</strong> e entra{" "}
          <strong className="text-ink">{money(total("income"))}</strong> no automático.
        </p>
        <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
          <Plus className="h-5 w-5" aria-hidden />
          Nova recorrência
        </button>
      </div>
      <FormError message={saveError} />

      {data.length === 0 ? (
        <EmptyState
          title="Aluguel, internet, aquele streaming que você nem abre"
          description="Cadastre uma vez e todo mês eu lanço como pendente. Dizer que esqueceu não cola mais."
        />
      ) : (
        <ul className="card divide-y-2 divide-hair">
          {data.map((r) => {
            const Icon = getCategoryVisual(r.category).icon;
            return (
              <li key={r.id} className={`flex items-center gap-2 p-2 pl-3 sm:gap-3 sm:p-3 sm:pl-4 ${r.active ? "" : "opacity-60"}`}>
                <Icon className="h-5 w-5 shrink-0 text-ink-2 max-sm:hidden" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-[13px] font-bold leading-snug sm:text-sm">{r.description}</p>
                  <p className="flex items-center gap-1.5 text-xs text-ink-2">
                    <Repeat className="h-3 w-3" aria-hidden />
                    {r.active ? `Todo dia ${r.dayOfMonth}` : "Pausada"} <span className="max-sm:hidden">· {getCategoryLabel(r.category)}</span>
                  </p>
                </div>
                <span className={`text-[13px] font-bold tabular-nums sm:text-sm ${r.type === "income" ? "text-good" : ""}`}>
                  {r.type === "income" ? "+" : "−"} {money(r.amountCents)}
                </span>
                <div className="flex">
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={saving}
                    aria-label={`${r.active ? "Pausar" : "Retomar"} ${r.description}`}
                    title={r.active ? "Pausar" : "Retomar"}
                    onClick={() =>
                      void save(
                        () => updateRecurrence(user!.uid, { ...r, active: !r.active }),
                        r.active ? `${r.description} pausada. Vá descansar, boleto.` : `${r.description} voltou à ativa.`,
                      )
                    }
                  >
                    {r.active ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={`Editar ${r.description}`}
                    title="Editar"
                    onClick={() => setEditing(r)}
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === "new" ? "Nova recorrência" : "Editar recorrência"}
      >
        {editing ? (
          <RecurrenceForm initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />
        ) : null}
      </Sheet>
    </div>
  );
}

function PlanningContent() {
  const [tab, setTab] = useState<Tab>("budgets");
  return (
    <AppShell title="Planos">
      <div className="mx-auto max-w-4xl">
        <div className="mb-5 max-w-sm">
          <Segmented<Tab>
            label="Planejamento"
            value={tab}
            onChange={setTab}
            options={[
              { value: "budgets", label: "Tetos" },
              { value: "recurrences", label: "Todo mês" },
            ]}
          />
        </div>
        {tab === "budgets" ? <BudgetsTab /> : <RecurrencesTab />}
      </div>
    </AppShell>
  );
}

export default function PlanningPage() {
  return (
    <AuthGuard>
      <PlanningContent />
    </AuthGuard>
  );
}
