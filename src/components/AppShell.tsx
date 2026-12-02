"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartColumn,
  CreditCard,
  TrendingUp,
  Wallet,
  Tags,
  Eye,
  EyeOff,
  Home,
  ListOrdered,
  Moon,
  Plus,
  Sun,
  Target,
  UserRound,
} from "lucide-react";
import { ChatPanel } from "@/components/ChatPanel";
import { PapiFace } from "@/components/Papi";
import { Sheet } from "@/components/ui";
import { useAppData } from "@/contexts/AppDataContext";
import { useAssistant } from "@/contexts/AssistantContext";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";

const NAV = [
  { href: "/", label: "Resumo", icon: Home },
  { href: "/lancamentos", label: "Lançamentos", icon: ListOrdered },
  { href: "/planejamento", label: "Planos", icon: Target },
  { href: "/analises", label: "Análises", icon: ChartColumn },
  { href: "/categorias", label: "Categorias", icon: Tags },
  { href: "/contas", label: "Contas", icon: Wallet },
  { href: "/cartoes", label: "Cartões", icon: CreditCard },
  { href: "/carteira", label: "Carteira", icon: TrendingUp },
] as const;

function isActive(pathname: string, href: string): boolean {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function AppShell({
  title,
  children,
  hasInlineChat = false,
}: {
  title: string;
  children: React.ReactNode;
  /** A página já mostra o chat em telas grandes */
  hasInlineChat?: boolean;
}) {
  const pathname = usePathname();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { hideValues, toggleHideValues } = useAppData();
  const { user } = useAuth();
  const { open, setOpen } = useAssistant();
  const closeChat = () => setOpen(false);

  useEffect(() => {
    document.title = `${title} · Papi Finanças`;
  }, [title]);

  const themeLabel =
    resolvedTheme === "dark" ? "Ativar modo claro" : "Ativar modo escuro";

  return (
    <div className="min-h-[100dvh] md:pl-64">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-gold focus:px-4 focus:py-2 focus:text-navy"
      >
        Pular para o conteúdo
      </a>

      {/* Lateral (desktop): sempre azul da marca */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto bg-navy px-4 py-5 text-cream md:flex dark:border-r-2 dark:border-hair">
        <Link href="/" className="mb-6 flex items-center gap-3 rounded-2xl p-1">
          <PapiFace size={72} priority />
          <span>
            <span className="block text-lg font-bold leading-tight text-gold">PAPI</span>
            <span className="block text-sm font-bold leading-tight">FINANÇAS</span>
            <span className="mt-1 block text-[11px] text-[#ff938c]">O caos tem gerente</span>
          </span>
        </Link>

        <nav className="flex flex-col gap-1" aria-label="Principal">
          {[...NAV, { href: "/perfil", label: "Perfil", icon: UserRound } as const].map(
            ({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex min-h-12 items-center gap-3 rounded-xl px-3.5 text-sm transition-colors ${
                    active
                      ? "bg-teal font-bold text-navy"
                      : "text-cream/80 hover:bg-white/10 hover:text-cream"
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" aria-hidden />
                  {label}
                </Link>
              );
            },
          )}
        </nav>

        <Link href="/lancamentos/novo" className="btn btn-primary mt-6">
          <Plus className="h-5 w-5" aria-hidden />
          Novo lançamento
        </Link>

        {user?.isLocal ? (
          <p className="mt-auto rounded-xl border-2 border-dashed border-cream/30 p-3 text-xs text-cream/80">
            <strong className="block text-gold">Modo local</strong>
            Tudo fica só neste navegador.
          </p>
        ) : null}
      </aside>

      <div className="flex min-h-[100dvh] min-w-0 flex-col">
        <header
          className="sticky top-0 z-20 border-b-2 border-hair bg-bg/95 backdrop-blur"
          style={{ paddingTop: "env(safe-area-inset-top)" }}
        >
          <div className="mx-auto flex w-full max-w-7xl items-center gap-1 px-4 py-2 md:px-8">
            <h1 className="min-w-0 flex-1 truncate text-lg font-bold md:text-xl">{title}</h1>
            {user?.isLocal ? (
              <span className="mr-1 rounded-full border-2 border-hair px-2 py-0.5 text-[11px] text-ink-2 md:hidden">
                Local
              </span>
            ) : null}
            <button
              type="button"
              className="icon-btn"
              onClick={toggleHideValues}
              aria-label={hideValues ? "Mostrar valores" : "Esconder valores"}
              title={hideValues ? "Mostrar valores" : "Esconder valores"}
            >
              {hideValues ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
            <button type="button" className="icon-btn max-md:!hidden" onClick={toggleTheme} aria-label={themeLabel} title={themeLabel}>
              {resolvedTheme === "dark" ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <Link href="/perfil" className="icon-btn md:!hidden" aria-label="Perfil">
              <UserRound className="h-5 w-5" />
            </Link>
            <Link href="/lancamentos/novo" className="icon-btn md:!hidden" aria-label="Novo lançamento">
              <Plus className="h-6 w-6" />
            </Link>
          </div>
        </header>

        <main
          id="conteudo"
          className="mx-auto w-full max-w-7xl flex-1 px-4 pb-36 pt-4 md:px-8 md:pb-28 md:pt-5"
        >
          {children}
        </main>
      </div>

      {/* Inferior (celular), com o Papi no meio */}
      <nav
        aria-label="Navegação"
        className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-navy bg-navy text-cream md:hidden dark:border-hair"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto grid max-w-3xl grid-cols-9 items-end px-1">
          {NAV.slice(0, 3).map((item) => (
            <MobileTab key={item.href} {...item} active={isActive(pathname, item.href)} />
          ))}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="relative -mt-9 flex flex-col items-center pb-1.5 text-xs font-bold text-gold"
          >
            <PapiFace size={72} priority />
            Papi
          </button>
          {NAV.slice(3).map((item) => (
            <MobileTab key={item.href} {...item} active={isActive(pathname, item.href)} />
          ))}
        </div>
      </nav>

      {/* Botão flutuante (desktop) */}
      {hasInlineChat ? null : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pop fixed bottom-6 right-6 z-30 hidden items-center gap-3 !rounded-full bg-gold py-1.5 pl-2 pr-6 text-left text-navy transition-transform hover:scale-105 md:flex"
        >
          <PapiFace size={72} />
          <span>
            <span className="block text-xs">Gastou com quê?</span>
            <span className="block text-base font-bold">Conte pro Papi</span>
          </span>
        </button>
      )}

      <Sheet open={open} onClose={closeChat} title="Fale com o Papi" flush>
        <ChatPanel className="h-[76dvh]" autoFocus onNavigate={closeChat} />
      </Sheet>
    </div>
  );
}

function MobileTab({
  href,
  label,
  icon: Icon,
  active,
}: (typeof NAV)[number] & { active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[60px] min-w-0 flex-col items-center justify-center gap-1 truncate text-[10px] ${
        active ? "font-bold text-gold" : "text-cream/75"
      }`}
    >
      <Icon className="h-5 w-5" aria-hidden />
      {label}
    </Link>
  );
}
