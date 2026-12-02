"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FlaskConical, LogOut, Monitor, Moon, Sun, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { PapiFace } from "@/components/Papi";
import { SectionTitle, Segmented } from "@/components/ui";
import { useAppData } from "@/contexts/AppDataContext";
import { useAssistant } from "@/contexts/AssistantContext";
import { useAuth } from "@/contexts/AuthContext";
import { ThemePreference, useTheme } from "@/contexts/ThemeContext";
import { useToast } from "@/contexts/ToastContext";
import { downloadCsv } from "@/lib/exportCsv";
import { getTodayDateString } from "@/lib/format";
import { seedSampleData } from "@/lib/sampleData";
import { clearLocalData } from "@/lib/store/localStore";
import { listAllTransactions } from "@/lib/transactions";

function ProfileContent() {
  const { user, logout, getToken } = useAuth();
  const { theme, setTheme } = useTheme();
  const { notifyChange, hideValues, toggleHideValues } = useAppData();
  const { clear } = useAssistant();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const uid = user!.uid;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast({ tone: "error", message: err instanceof Error ? err.message : "Não deu certo. Tente de novo." });
    } finally {
      setBusy(false);
    }
  }

  const exportAll = () =>
    run(async () => {
      const items = await listAllTransactions(uid);
      if (!items.length) return toast({ message: "Não há lançamentos para exportar." });
      downloadCsv(items, `papi-financas-${getTodayDateString()}.csv`);
    });

  const seed = () =>
    run(async () => {
      if ((await listAllTransactions(uid)).length > 0) {
        return toast({ message: "Você já tem lançamentos. Não vou misturar com os de exemplo." });
      }
      await seedSampleData(uid);
      notifyChange();
      toast({ message: "Dados de exemplo carregados." });
      router.push("/");
    });

  async function resetAccount() {
    setResetting(true);
    try {
      if (user?.isLocal) {
        clearLocalData();
      } else {
        const token = await getToken(true);
        if (!token) throw new Error("Sua sessão expirou. Entre novamente e tente outra vez.");
        const response = await fetch("/api/reset-account", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = (await response.json().catch(() => ({}))) as { message?: string };
        if (!response.ok) throw new Error(body.message ?? "Não foi possível resetar sua conta.");
      }

      clear();
      setTheme("system");
      if (hideValues) toggleHideValues();
      notifyChange();
      setConfirmingReset(false);
      toast({ message: "Sua conta foi resetada. Você já pode começar do zero." });
    } catch (error) {
      toast({
        tone: "error",
        message: error instanceof Error ? error.message : "Não foi possível resetar sua conta. Tente novamente.",
      });
    } finally {
      setResetting(false);
    }
  }

  return (
    <AppShell title="Perfil">
      <div className="mx-auto max-w-xl space-y-5">
        <section className="pop flex items-center gap-4 bg-navy p-5 text-cream">
          <PapiFace size={88} />
          <div className="min-w-0">
            <p className="text-xs text-cream/75">{user?.isLocal ? "Você está no" : "Conta conectada"}</p>
            <p className="truncate text-lg font-bold">{user?.isLocal ? "Modo local" : (user?.email ?? "Sem e-mail")}</p>
            <p className="mt-1 text-sm text-cream/80">
              {user?.isLocal
                ? "Os dados moram só neste navegador. Limpar o navegador apaga tudo."
                : "Seus lançamentos ficam na sua conta e só você acessa."}
            </p>
          </div>
        </section>

        <section className="card p-5">
          <SectionTitle>Aparência</SectionTitle>
          <Segmented<ThemePreference>
            label="Tema"
            value={theme}
            onChange={setTheme}
            options={[
              { value: "light", label: "Claro", icon: <Sun className="h-4 w-4" aria-hidden /> },
              { value: "dark", label: "Escuro", icon: <Moon className="h-4 w-4" aria-hidden /> },
              { value: "system", label: "Auto", icon: <Monitor className="h-4 w-4" aria-hidden /> },
            ]}
          />
        </section>

        <section className="card space-y-3 p-5">
          <SectionTitle>Seus dados</SectionTitle>
          <button type="button" disabled={busy || resetting} className="btn btn-ghost w-full" onClick={exportAll}>
            <Download className="h-4 w-4" aria-hidden />
            Exportar tudo em CSV
          </button>
          {user?.isLocal ? (
            <button type="button" disabled={busy || resetting} className="btn btn-ghost w-full" onClick={seed}>
              <FlaskConical className="h-4 w-4" aria-hidden />
              Carregar dados de exemplo
            </button>
          ) : null}
          <button
            type="button"
            disabled={busy || resetting}
            className="btn btn-danger w-full"
            onClick={() => setConfirmingReset(true)}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            Resetar minha conta
          </button>
        </section>

        <button
          type="button"
          disabled={busy || resetting}
          className="btn btn-ghost w-full"
          onClick={() =>
            run(async () => {
              await logout();
              router.replace("/login");
            })
          }
        >
          <LogOut className="h-4 w-4" aria-hidden />
          Sair
        </button>
      </div>

      {confirmingReset ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="presentation">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-account-title"
            className="card w-full max-w-md space-y-5 p-6 shadow-2xl"
          >
            <div>
              <h2 id="reset-account-title" className="text-lg font-bold">Resetar minha conta?</h2>
              <p className="mt-2 text-sm text-muted">
                Todos os seus lançamentos, contas, cartões, categorias, configurações, conversas e arquivos serão apagados permanentemente. Seu acesso ao aplicativo será mantido.
              </p>
            </div>
            <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={resetting}
                className="btn btn-ghost"
                onClick={() => setConfirmingReset(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={resetting}
                className="btn btn-danger"
                onClick={() => void resetAccount()}
              >
                {resetting ? "Resetando…" : "Sim, resetar minha conta"}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </AppShell>
  );
}

export default function ProfilePage() {
  return (
    <AuthGuard>
      <ProfileContent />
    </AuthGuard>
  );
}
