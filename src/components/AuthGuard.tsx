"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { LoadingState } from "./States";

export function FirebaseNotConfiguredNotice() {
  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-md flex-col justify-center px-5 py-8">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 shadow-sm">
        <h1 className="text-lg font-bold">Configuração do Firebase pendente</h1>
        <p className="mt-2 text-sm leading-relaxed">
          Para usar a autenticação e o banco de dados, crie um arquivo{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
            .env.local
          </code>{" "}
          na raiz do projeto com base no{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-xs">
            .env.example
          </code>{" "}
          e preencha as variáveis públicas do seu projeto Firebase:
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 font-mono text-xs text-amber-900">
          <li>NEXT_PUBLIC_FIREBASE_API_KEY</li>
          <li>NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN</li>
          <li>NEXT_PUBLIC_FIREBASE_PROJECT_ID</li>
          <li>NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET</li>
          <li>NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID</li>
          <li>NEXT_PUBLIC_FIREBASE_APP_ID</li>
        </ul>
      </div>
    </div>
  );
}

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, loading, configured } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (configured && !loading && !user) {
      router.replace("/login");
    }
  }, [configured, loading, user, router]);

  if (!configured) {
    return <FirebaseNotConfiguredNotice />;
  }

  if (loading || !user) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#F4F6F8] dark:bg-[#090D16]">
        <LoadingState label="Verificando sessão..." />
      </div>
    );
  }

  return <>{children}</>;
}
