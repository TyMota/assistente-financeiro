"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ListOrdered,
  Moon,
  Plus,
  Sun,
  User,
  Wallet,
} from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";

const NAV_ITEMS = [
  { href: "/", label: "Resumo", icon: LayoutDashboard },
  { href: "/lancamentos", label: "Lançamentos", icon: ListOrdered },
  { href: "/perfil", label: "Perfil", icon: User },
] as const;

export function AppShell({
  title,
  children,
  showAddButton = true,
}: {
  title: string;
  children: React.ReactNode;
  showAddButton?: boolean;
}) {
  const pathname = usePathname();
  const { resolvedTheme, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-[100dvh] w-full flex-col bg-[#F4F6F8] text-slate-900 dark:bg-[#090D16] dark:text-slate-100 md:flex-row">
      {/* Navegação lateral para desktop */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200/80 bg-white px-4 py-6 dark:border-slate-800/80 dark:bg-[#0F1522] md:flex">
        <div className="mb-8 flex items-center justify-between px-2">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-slate-900 text-emerald-400 shadow-xs dark:bg-emerald-500/15">
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
                Papi Finanças
              </p>
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                Assistente
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              resolvedTheme === "dark"
                ? "Ativar modo claro"
                : "Ativar modo escuro"
            }
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200/80 text-slate-500 active:bg-slate-100 dark:border-slate-800 dark:text-slate-400 dark:active:bg-slate-800"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1" aria-label="Principal">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-11 items-center gap-3 rounded-xl px-3.5 text-sm font-semibold transition-all ${
                  active
                    ? "bg-slate-900 text-white shadow-xs dark:bg-emerald-600 dark:text-white"
                    : "text-slate-600 active:bg-slate-100 dark:text-slate-400 dark:active:bg-slate-800"
                }`}
              >
                <Icon
                  className={`h-4.5 w-4.5 shrink-0 ${
                    active
                      ? "text-emerald-400 dark:text-white"
                      : "text-slate-400 dark:text-slate-500"
                  }`}
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {showAddButton ? (
          <Link
            href="/lancamentos/novo"
            className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors active:bg-emerald-700"
          >
            <Plus className="h-5 w-5" />
            <span>Novo lançamento</span>
          </Link>
        ) : null}
      </aside>

      {/* Área principal */}
      <div className="flex min-h-[100dvh] flex-1 flex-col">
        <header
          className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/70 bg-[#F4F6F8]/85 px-4 py-3 backdrop-blur-xl dark:border-slate-800/80 dark:bg-[#090D16]/85 md:px-8"
          style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}
        >
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-900 text-emerald-400 dark:bg-emerald-500/15 md:hidden">
              <Wallet className="h-4 w-4" />
            </div>
            <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
              {title}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={
                resolvedTheme === "dark"
                  ? "Ativar modo claro"
                  : "Ativar modo escuro"
              }
              className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-200/80 bg-white text-slate-600 active:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:active:bg-slate-800 md:hidden"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="h-4.5 w-4.5 text-amber-400" />
              ) : (
                <Moon className="h-4.5 w-4.5" />
              )}
            </button>

            {showAddButton ? (
              <Link
                href="/lancamentos/novo"
                aria-label="Adicionar receita ou despesa"
                className="flex min-h-11 items-center justify-center gap-1.5 rounded-full bg-slate-900 px-4 text-xs font-semibold text-white shadow-xs active:bg-slate-800 dark:bg-emerald-600 dark:active:bg-emerald-700 md:hidden"
              >
                <Plus className="h-4 w-4 text-emerald-400 dark:text-white" />
                <span>Novo</span>
              </Link>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-4 md:px-8 md:pb-12 md:pt-6">
          {children}
        </main>
      </div>

      {/* Navegação inferior fixa para celular / WebView */}
      <nav
        aria-label="Navegação inferior"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/90 backdrop-blur-xl dark:border-slate-800/80 dark:bg-[#0F1522]/90 md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto grid max-w-md grid-cols-3 px-2 py-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-13 flex-col items-center justify-center gap-1 rounded-2xl py-1.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? "text-slate-900 dark:text-white"
                    : "text-slate-400 active:text-slate-700 dark:text-slate-500 dark:active:text-slate-300"
                }`}
              >
                <span
                  className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${
                    active
                      ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400"
                      : "bg-transparent"
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
