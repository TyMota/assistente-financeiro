"use client";

import { useEffect, useState } from "react";
import { BookOpen, Briefcase, Baby, Banknote, Bitcoin, Building2, Car, ChartNoAxesCombined, CircleDollarSign, Coins, CreditCard, Gamepad2, Gem, HeartPulse, Home, Landmark, Laptop, MoreHorizontal, PawPrint, PiggyBank, Plane, Receipt, Shirt, ShoppingBag, TrendingUp, Utensils, Wallet, Pencil, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { SectionTitle, Sheet } from "@/components/ui";
import { useAccountTypes, useAppData } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { listCategories, removeCategory, saveCategory } from "@/lib/categories";
import { getStore } from "@/lib/store";
import { deleteAccountType, saveAccountType } from "@/lib/accountTypes";
import { CATEGORIES, getAccountTypeOptions, INVESTMENT_CATEGORY_ID, type AccountTypeOption, type CategoryOption, type TransactionType } from "@/lib/types";

const ICONS = { Utensils, Shirt, Home, Car, HeartPulse, Receipt, Gamepad2, BookOpen, Briefcase, Laptop, TrendingUp, CircleDollarSign, ShoppingBag, Plane, Baby, PawPrint, MoreHorizontal };
const ACCOUNT_TYPE_ICONS = { Wallet, Landmark, CreditCard, Banknote, PiggyBank, BriefcaseBusiness: Briefcase, CircleDollarSign, Building2, TrendingUp, ChartNoAxesCombined, Coins, Bitcoin, Gem };
const COLORS = ["#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16", "#22c55e", "#10b981", "#14b8a6", "#06b6d4", "#0ea5e9", "#3b82f6", "#6366f1", "#8b5cf6", "#a855f7", "#d946ef", "#ec4899", "#64748b"];
const EMPTY = { label: "", color: COLORS[5], icon: "CircleDollarSign" };

function CategoriesContent() {
  const { user } = useAuth();
  const { version, notifyChange } = useAppData();
  const accountTypesState = useAccountTypes();
  const toast = useToast();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [editing, setEditing] = useState<CategoryOption | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY);
  const [type, setType] = useState<TransactionType>("expense");
  const [deleting, setDeleting] = useState<CategoryOption | null>(null);
  const [replacement, setReplacement] = useState("");
  const [linkedCount, setLinkedCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [typeEditorOpen, setTypeEditorOpen] = useState(false);
  const [editingAccountType, setEditingAccountType] = useState<string | null>(null);
  const [accountTypeDraft, setAccountTypeDraft] = useState({ label: "", color: "#7c3aed", icon: "Wallet" });
  const [deletingAccountType, setDeletingAccountType] = useState<AccountTypeOption | null>(null);
  const [accountTypeReplacement, setAccountTypeReplacement] = useState("");
  const [accountTypeLinkedCount, setAccountTypeLinkedCount] = useState(0);
  const uid = user!.uid;

  useEffect(() => { let alive = true; void listCategories(uid).then((items) => { if (alive) setCategories(items); }).catch(() => toast({ tone: "error", message: "Não consegui carregar as categorias." })); return () => { alive = false; }; }, [uid, version, toast]);
  const available = categories.filter((c) => c.type === (editing?.type ?? deleting?.type ?? type));
  const accountTypes = accountTypesState.data ?? getAccountTypeOptions();
  function startCreate(nextType: TransactionType) { setEditing(null); setType(nextType); setDraft({ ...EMPTY, color: nextType === "income" ? COLORS[9] : COLORS[5] }); setEditorOpen(true); }
  function startEdit(category: CategoryOption) { setEditing(category); setType(category.type); setDraft({ label: category.label, color: category.color ?? (category.type === "income" ? COLORS[9] : COLORS[5]), icon: category.icon ?? "MoreHorizontal" }); setEditorOpen(true); }
  async function submit(e: React.FormEvent) { e.preventDefault(); setBusy(true); try { await saveCategory(uid, { ...draft, type: editing?.type ?? type }, editing?.id); notifyChange(); setEditorOpen(false); setEditing(null); toast({ message: "Categoria salva." }); } catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui salvar a categoria." }); } finally { setBusy(false); } }
  async function askDelete(category: CategoryOption) { setDeleting(category); setReplacement(""); try { const [tx, rec] = await Promise.all([getStore().listAll(uid), getStore().listRecurrences(uid)]); setLinkedCount(tx.filter((item) => item.category === category.id).length + rec.filter((item) => item.category === category.id).length); } catch { toast({ tone: "error", message: "Não consegui verificar os vínculos." }); setDeleting(null); } }
  async function confirmDelete() { if (!deleting) return; setBusy(true); try { await removeCategory(uid, deleting.id, replacement || undefined); notifyChange(); setDeleting(null); toast({ message: "Categoria excluída." }); } catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui excluir a categoria." }); } finally { setBusy(false); } }

  function startCreateAccountType() {
    setEditingAccountType(null);
    setAccountTypeDraft({ label: "", color: "#7c3aed", icon: "Wallet" });
    setTypeEditorOpen(true);
  }
  function startEditAccountType(item: AccountTypeOption) {
    setEditingAccountType(item.id);
    setAccountTypeDraft({ label: item.label, color: item.color, icon: item.icon });
    setTypeEditorOpen(true);
  }
  async function submitAccountType(event: React.FormEvent) {
    event.preventDefault(); setBusy(true);
    try {
      await saveAccountType(uid, accountTypeDraft, editingAccountType ?? undefined);
      notifyChange(); setTypeEditorOpen(false); toast({ message: "Tipo de conta salvo." });
    } catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui salvar o tipo." }); }
    finally { setBusy(false); }
  }
  async function askDeleteAccountType(item: AccountTypeOption) {
    setDeletingAccountType(item); setAccountTypeReplacement("");
    try {
      const accounts = await getStore().listAccounts(uid);
      setAccountTypeLinkedCount(accounts.filter((account) => account.type === item.id).length);
    } catch { setDeletingAccountType(null); toast({ tone: "error", message: "Não consegui verificar as contas vinculadas." }); }
  }
  async function confirmDeleteAccountType() {
    if (!deletingAccountType) return;
    setBusy(true);
    try {
      await deleteAccountType(uid, deletingAccountType.id, accountTypeReplacement || undefined);
      notifyChange(); setDeletingAccountType(null); toast({ message: "Tipo excluído; contas e históricos preservados." });
    } catch (error) { toast({ tone: "error", message: error instanceof Error ? error.message : "Não consegui excluir o tipo." }); }
    finally { setBusy(false); }
  }

  return <AppShell title="Categorias">
    <div className="mx-auto max-w-4xl space-y-6">
      <p className="text-sm text-ink-2">Organize receitas e despesas com nomes, cores e ícones que façam sentido para você.</p>
      {(["expense", "income"] as const).map((kind) => <section key={kind} className="card p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3"><SectionTitle>{kind === "expense" ? "Despesas" : "Receitas"}</SectionTitle><button className="btn btn-primary !min-h-10 !px-3" onClick={() => startCreate(kind)}><Plus className="h-4 w-4"/> Nova</button></div>
        <ul className="grid gap-2 sm:grid-cols-2">{categories.filter((c) => c.type === kind).map((category) => { const Icon = ICONS[category.icon as keyof typeof ICONS] ?? MoreHorizontal; const locked = CATEGORIES.some((c) => c.id === category.id); const special = category.id === INVESTMENT_CATEGORY_ID; return <li key={category.id} className="flex items-center gap-3 rounded-xl border-2 border-hair p-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ color: category.color ?? "var(--ink)", backgroundColor: `${category.color ?? "#64748b"}20` }}><Icon className="h-5 w-5"/></span><span className="min-w-0 flex-1 truncate font-bold">{category.label}{special ? <small className="ml-2 text-ink-2">Especial</small> : null}</span><button aria-label={`Editar ${category.label}`} disabled={special} title={special ? "Categoria especial do sistema" : "Editar categoria"} className="icon-btn !h-10 !w-10 disabled:opacity-30" onClick={() => startEdit(category)}><Pencil className="h-4 w-4"/></button><button aria-label={`Excluir ${category.label}`} disabled={locked} title={locked ? "Categorias padrão não podem ser excluídas" : "Excluir categoria"} className="icon-btn !h-10 !w-10 text-bad disabled:opacity-30" onClick={() => void askDelete(category)}><Trash2 className="h-4 w-4"/></button></li>; })}</ul>
      </section>)}
      <section className="card p-4 sm:p-6"><div className="mb-4 flex items-center justify-between gap-3"><div><SectionTitle>Tipos de conta</SectionTitle><p className="text-sm text-ink-2">Personalize os tipos disponíveis ao cadastrar contas.</p></div><button className="btn btn-primary !min-h-10 !px-3" onClick={startCreateAccountType}><Plus className="h-4 w-4"/> Novo tipo</button></div><ul className="grid gap-2 sm:grid-cols-2">{accountTypes.map((item) => { const Icon = ACCOUNT_TYPE_ICONS[item.icon as keyof typeof ACCOUNT_TYPE_ICONS] ?? CircleDollarSign; return <li key={item.id} className="flex items-center gap-3 rounded-xl border-2 border-hair p-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ color: item.color, backgroundColor: `${item.color}20` }}><Icon className="h-5 w-5"/></span><span className="min-w-0 flex-1 truncate font-bold">{item.label}</span><button aria-label={`Editar tipo ${item.label}`} className="icon-btn !h-10 !w-10" onClick={() => startEditAccountType(item)}><Pencil className="h-4 w-4"/></button><button aria-label={`Excluir tipo ${item.label}`} className="icon-btn !h-10 !w-10 text-bad" onClick={() => void askDeleteAccountType(item)}><Trash2 className="h-4 w-4"/></button></li>; })}</ul></section>
    </div>
    <Sheet open={typeEditorOpen} onClose={() => setTypeEditorOpen(false)} title={editingAccountType ? "Editar tipo de conta" : "Novo tipo de conta"}>
      <form onSubmit={(event) => void submitAccountType(event)} className="space-y-5">
        <label className="block text-sm font-bold">Nome<input className="field mt-1" maxLength={40} minLength={2} required value={accountTypeDraft.label} onChange={(event) => setAccountTypeDraft({ ...accountTypeDraft, label: event.target.value })}/></label>
        <div><p className="mb-2 text-sm font-bold">Cor</p><div className="flex flex-wrap gap-2">{COLORS.map((color) => <button key={color} type="button" aria-label={`Cor ${color}`} aria-pressed={accountTypeDraft.color === color} onClick={() => setAccountTypeDraft({ ...accountTypeDraft, color })} className="h-9 w-9 rounded-full border-2 border-line aria-pressed:ring-4 aria-pressed:ring-teal" style={{ backgroundColor: color }}/>)}</div></div>
        <div><p className="mb-2 text-sm font-bold">Ícone</p><div className="grid grid-cols-6 gap-2">{Object.entries(ACCOUNT_TYPE_ICONS).map(([name, Icon]) => <button type="button" key={name} aria-label={name} aria-pressed={accountTypeDraft.icon === name} onClick={() => setAccountTypeDraft({ ...accountTypeDraft, icon: name })} className="flex h-11 items-center justify-center rounded-xl border-2 border-hair aria-pressed:border-teal aria-pressed:bg-good-soft"><Icon className="h-5 w-5"/></button>)}</div></div>
        <button disabled={busy} className="btn btn-primary w-full">Salvar tipo</button>
      </form>
    </Sheet>
    <Sheet open={Boolean(deletingAccountType)} onClose={() => setDeletingAccountType(null)} title="Excluir tipo de conta">
      <p className="mb-4 text-sm">{accountTypeLinkedCount ? `${accountTypeLinkedCount} conta(s) usam este tipo. Escolha outro tipo para reclassificá-las; saldos e movimentações serão mantidos.` : "Nenhuma conta usa este tipo."}</p>
      {accountTypeLinkedCount ? <label className="mb-4 block text-sm font-bold">Reclassificar para<select className="field mt-1" required value={accountTypeReplacement} onChange={(event) => setAccountTypeReplacement(event.target.value)}><option value="">Selecione outro tipo</option>{accountTypes.filter((item) => item.id !== deletingAccountType?.id).map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label> : null}
      <div className="space-y-3"><button className="btn btn-danger w-full" disabled={busy || (accountTypeLinkedCount > 0 && !accountTypeReplacement)} onClick={() => void confirmDeleteAccountType()}>Excluir tipo</button><button className="btn btn-ghost w-full" onClick={() => setDeletingAccountType(null)}>Cancelar</button></div>
    </Sheet>

    <Sheet open={editorOpen} onClose={() => setEditorOpen(false)} title={editing ? "Editar categoria" : `Nova categoria de ${type === "expense" ? "despesa" : "receita"}`}>
      <form onSubmit={submit} className="space-y-5"><label className="block text-sm font-bold">Nome<input className="field mt-1" maxLength={40} minLength={2} required value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })}/></label>
        {!editing ? <div><p className="mb-2 text-sm font-bold">Tipo</p><div className="flex gap-2"><button type="button" className="chip" aria-pressed={type === "expense"} onClick={() => setType("expense")}>Despesa</button><button type="button" className="chip" aria-pressed={type === "income"} onClick={() => setType("income")}>Receita</button></div></div> : null}
        <div><p className="mb-2 text-sm font-bold">Cor</p><div className="flex flex-wrap gap-2">{COLORS.map((color) => <button key={color} type="button" aria-label={`Cor ${color}`} aria-pressed={draft.color === color} onClick={() => setDraft({ ...draft, color })} className="h-9 w-9 rounded-full border-2 border-line aria-pressed:ring-4 aria-pressed:ring-teal" style={{ backgroundColor: color }}/>)}</div></div>
        <div><p className="mb-2 text-sm font-bold">Ícone</p><div className="grid grid-cols-6 gap-2">{Object.entries(ICONS).map(([name, Icon]) => <button type="button" key={name} aria-label={name} aria-pressed={draft.icon === name} onClick={() => setDraft({ ...draft, icon: name })} className="flex h-11 items-center justify-center rounded-xl border-2 border-hair aria-pressed:border-teal aria-pressed:bg-good-soft"><Icon className="h-5 w-5"/></button>)}</div></div>
        <button disabled={busy} className="btn btn-primary w-full">Salvar categoria</button>
      </form>
    </Sheet>
    <Sheet open={Boolean(deleting)} onClose={() => setDeleting(null)} title="Excluir categoria">
      <p className="mb-4 text-sm">{linkedCount ? `Encontramos ${linkedCount} vínculo(s) entre lançamentos e recorrências. Escolha uma categoria de ${deleting?.type === "expense" ? "despesa" : "receita"} para transferi-los e preservar o histórico.` : "Esta categoria não tem lançamentos ou recorrências vinculados."}</p>
      {linkedCount ? <label className="mb-4 block text-sm font-bold">Transferir para<select className="field mt-1" required value={replacement} onChange={(e) => setReplacement(e.target.value)}><option value="">Selecione uma categoria</option>{available.filter((c) => c.id !== deleting?.id).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label> : null}
      <div className="space-y-3"><button className="btn btn-danger w-full" disabled={busy || (linkedCount > 0 && !replacement)} onClick={() => void confirmDelete()}>Excluir categoria</button><button className="btn btn-ghost w-full" onClick={() => setDeleting(null)}>Cancelar</button></div>
    </Sheet>
  </AppShell>;
}

export default function CategoriesPage() { return <AuthGuard><CategoriesContent/></AuthGuard>; }
