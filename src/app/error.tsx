"use client";

import { useEffect } from "react";
import { Sticker } from "@/components/Papi";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[papi]", error);
  }, [error]);

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <Sticker name="fogo" width={120} />
      <h1 className="text-2xl font-bold">A calculadora pegou fogo</h1>
      <p className="max-w-sm text-sm text-ink-2">
        Foi erro meu, e olhe que é raro eu admitir. O que já tava salvo continua salvo.
      </p>
      <button type="button" onClick={reset} className="btn btn-primary">
        Tentar de novo
      </button>
    </main>
  );
}
