"use client";

import { useEffect, useState } from "react";
import { PapiFace, Sticker, type StickerName } from "@/components/Papi";
import { LOADING_LINES, pick } from "@/lib/papiVoice";

export function LoadingState({ label }: { label?: string }) {
  // Sorteia depois de montar para não divergir do HTML do servidor
  const [line, setLine] = useState(label ?? "Carregando...");
  useEffect(() => {
    if (!label) setLine(pick("loading", LOADING_LINES));
  }, [label]);

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-14 text-ink-2" role="status">
      <PapiFace size={72} className="animate-bounce" />
      <p className="text-sm">{line}</p>
    </div>
  );
}

/** Ocupa a tela inteira: sessão, redirecionamentos. */
export function FullScreenLoading() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center">
      <LoadingState />
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  sticker = "boleto",
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
  sticker?: StickerName;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <Sticker name={sticker} width={96} className="mb-4" />
      <h3 className="text-base font-bold">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-ink-2">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center" role="alert">
      <Sticker name="fogo" width={88} className="mb-4" />
      <p className="max-w-sm text-sm">{message}</p>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn btn-primary mt-5">
          Tentar de novo
        </button>
      ) : null}
    </div>
  );
}
