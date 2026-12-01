"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** Volta no histórico; se a página foi aberta direto, vai para a lista. */
export function useGoBack(fallback = "/lancamentos") {
  const router = useRouter();
  return () => {
    if (window.history.length > 1) router.back();
    else router.push(fallback);
  };
}

export function BackButton() {
  const goBack = useGoBack();
  return (
    <button
      type="button"
      onClick={goBack}
      className="mb-2 inline-flex min-h-11 items-center gap-2 rounded-xl pr-3 text-sm text-ink-2 hover:text-ink"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Voltar
    </button>
  );
}
