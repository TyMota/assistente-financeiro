"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, FlaskConical, LogOut, Monitor, Moon, Sun, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { AuthGuard } from "@/components/AuthGuard";
import { PapiFace } from "@/components/Papi";
import { SectionTitle, Segmented, Sheet } from "@/components/ui";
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
  const { user, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { notifyChange } = useAppData();
  const { clear } = useAssistant();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirmingWipe, setConfirmingWipe] = useState(false);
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
      if (!items.length) return toast({ message: "Exportar o quê? Tá vazio." });
      downloadCsv(items, `papi-financas-${getTodayDateString()}.csv`);
    });

  const seed = () =>
    run(async () => {
      if ((await listAllTransactions(uid)).length > 0) {
        return toast({ message: "Você já tem lançamento de verdade. Não vou misturar com os de mentira." });
      }
      await seedSampleData(uid);
      notifyChange();
      toast({ message: "Pronto, seis meses de perrengue inventado." });
      router.push("/");
    });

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
          <button type="button" disabled={busy} className="btn btn-ghost w-full" onClick={exportAll}>
            <Download className="h-4 w-4" aria-hidden />
            Exportar tudo em CSV
          </button>
          {user?.isLocal ? (
            <>
              <button type="button" disabled={busy} className="btn btn-ghost w-full" onClick={seed}>
                <FlaskConical className="h-4 w-4" aria-hidden />
                Carregar dados de exemplo
              </button>
              <button type="button" disabled={busy} className="btn btn-danger w-full" onClick={() => setConfirmingWipe(true)}>
                <Trash2 className="h-4 w-4" aria-hidden />
                Apagar dados locais
              </button>
            </>
          ) : null}
        </section>

        <button
          type="button"
          disabled={busy}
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

      <Sheet open={confirmingWipe} onClose={() => setConfirmingWipe(false)} title="Apagar tudo?">
        <p className="mb-4 text-sm">
          Lançamentos, tetos e recorrências deste navegador somem, sem volta. Agora é sério: exporte o CSV antes, se quiser guardar.
        </p>
        <div className="space-y-3">
          <button
            type="button"
            className="btn btn-danger w-full"
            onClick={() => {
              clearLocalData();
              clear();
              notifyChange();
              setConfirmingWipe(false);
              toast({ message: "Tudo apagado. Ficha limpa, por enquanto." });
            }}
          >
            Apagar tudo
          </button>
          <button type="button" className="btn btn-ghost w-full" onClick={() => setConfirmingWipe(false)}>
            Deixa quieto
          </button>
        </div>
      </Sheet>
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
