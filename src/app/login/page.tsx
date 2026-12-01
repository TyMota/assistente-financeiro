"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, FlaskConical } from "lucide-react";
import { PapiFace } from "@/components/Papi";
import { FullScreenLoading } from "@/components/States";
import { FormError } from "@/components/ui";
import { mapFirebaseAuthError, useAuth } from "@/contexts/AuthContext";
import { seedSampleData } from "@/lib/sampleData";
import { listAllTransactions } from "@/lib/transactions";

export default function LoginPage() {
  const { user, loading, configured } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  if (loading || user) return <FullScreenLoading />;

  return (
    <div className="grid min-h-[100dvh] bg-bg lg:grid-cols-[1.1fr_1fr]">
      <div className="flex flex-col items-center justify-center gap-5 bg-navy px-6 py-8 text-center text-cream lg:gap-8 lg:p-12">
        <Image
          src="/brand/papi-logo.webp"
          alt="Papi Finanças. O caos tem gerente."
          width={480}
          height={494}
          priority
          className="hidden h-auto w-[min(480px,36vw)] min-w-[360px] lg:block"
        />
        <PapiFace size={128} priority className="lg:hidden" />
        <div>
          <p className="text-2xl font-bold uppercase leading-tight lg:text-4xl">
            O cabelo foi.
            <br />O boleto ficou.
          </p>
          <p className="mt-3 text-sm text-cream/80 lg:text-base">
            <strong className="text-gold">Papi Finanças.</strong> O caos tem gerente.
          </p>
        </div>
      </div>

      <div
        className="flex items-center justify-center px-5 py-8"
        style={{ paddingBottom: "max(2rem, env(safe-area-inset-bottom))" }}
      >
        <div className="w-full max-w-sm">{configured ? <AccountForm /> : <LocalEntry />}</div>
      </div>
    </div>
  );
}

function LocalEntry() {
  const { enterLocal } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enter(withSamples: boolean) {
    setBusy(true);
    setError(null);
    try {
      // Nunca mistura exemplo com lançamentos de verdade
      if (withSamples && (await listAllTransactions("local")).length === 0) {
        await seedSampleData("local");
      }
      enterLocal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "O navegador bloqueou o armazenamento.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Chame o Papi</h1>
      <p className="text-sm text-ink-2">
        Modo local: sem cadastro, e os dados ficam só neste navegador.
      </p>
      <FormError message={error} />
      <button type="button" disabled={busy} className="btn btn-primary w-full" onClick={() => enter(false)}>
        Entrar zerado
      </button>
      <button type="button" disabled={busy} className="btn btn-ghost w-full" onClick={() => enter(true)}>
        <FlaskConical className="h-4 w-4" aria-hidden />
        Entrar com dados de exemplo
      </button>
      <details className="text-sm text-ink-2">
        <summary className="inline-flex min-h-11 items-center underline underline-offset-4">
          Quero login e nuvem (Firebase)
        </summary>
        <p className="mt-1">
          Copie <code>.env.example</code> para <code>.env.local</code>, preencha as variáveis
          NEXT_PUBLIC_FIREBASE e reinicie o servidor. Os dados locais não são migrados.
        </p>
      </details>
    </div>
  );
}

function AccountForm() {
  const { signIn, signUp, signInWithGoogle, resetPassword } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const isLogin = mode === "login";

  async function run(action: () => Promise<void>, goHome: boolean) {
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await action();
      if (goHome) router.replace("/");
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Bote e-mail e senha, que eu não adivinho.");
      return;
    }
    void run(() => (isLogin ? signIn(email, password) : signUp(email, password)), true);
  }

  function handleReset() {
    if (!email.trim()) {
      setError("Escreva seu e-mail ali em cima primeiro.");
      return;
    }
    void run(async () => {
      await resetPassword(email);
      setNotice("Se esse e-mail tiver conta, o link de senha nova já está a caminho.");
    }, false);
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{isLogin ? "Voltou, foi?" : "Criou coragem, foi?"}</h1>
        <p className="mt-1 text-sm text-ink-2">
          {isLogin ? "Entre, que a calculadora já tá ligada e o julgamento também." : "Crie sua conta. É de graça, ao contrário de tudo que você fez este mês."}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div>
          <label htmlFor="email" className="mb-1.5 block text-sm font-bold">E-mail</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@exemplo.com"
            className="field"
          />
        </div>
        <div>
          <label htmlFor="password" className="mb-1.5 block text-sm font-bold">Senha</label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete={isLogin ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo de 6 caracteres"
              className="field !pr-12"
            />
            <button
              type="button"
              className="icon-btn absolute right-0.5 top-0.5"
              aria-label={showPassword ? "Esconder senha" : "Mostrar senha"}
              onClick={() => setShowPassword((v) => !v)}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {isLogin ? (
            <button type="button" disabled={submitting} onClick={handleReset} className="min-h-11 text-sm text-ink-2 underline underline-offset-4">
              Esqueci a senha
            </button>
          ) : null}
        </div>

        <FormError message={error} />
        {notice ? (
          <p role="status" className="rounded-xl bg-good-soft px-4 py-3 text-sm text-good">{notice}</p>
        ) : null}

        <button type="submit" disabled={submitting} className="btn btn-primary w-full">
          {submitting ? "Conferindo..." : isLogin ? "Entrar" : "Criar conta"}
        </button>
      </form>

      <button
        type="button"
        disabled={submitting}
        onClick={() => void run(signInWithGoogle, true)}
        className="btn btn-ghost w-full"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
          <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
          <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
          <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
          <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
        </svg>
        Continuar com Google
      </button>

      <button
        type="button"
        className="min-h-11 text-sm underline underline-offset-4"
        onClick={() => {
          setMode(isLogin ? "register" : "login");
          setError(null);
          setNotice(null);
        }}
      >
        {isLogin ? "Ainda não tem conta? Crie uma" : "Já tem conta? Entre"}
      </button>
    </div>
  );
}
