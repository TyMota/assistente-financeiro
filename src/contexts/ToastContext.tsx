"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { X } from "lucide-react";

interface Toast {
  id: number;
  message: string;
  tone: "info" | "error";
  action?: { label: string; run: () => void | Promise<void> };
}

type ShowToast = (toast: Omit<Toast, "id" | "tone"> & { tone?: Toast["tone"] }) => void;

const ToastContext = createContext<ShowToast | null>(null);

const DURATION_MS = 6000;

/** Um aviso por vez: o mais novo substitui o anterior. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const nextId = useRef(0);

  const show = useCallback<ShowToast>((input) => {
    setToast({ tone: "info", ...input, id: nextId.current++ });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(96px+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-6"
      >
        {toast ? (
          <div
            key={toast.id}
            role={toast.tone === "error" ? "alert" : "status"}
            className={`pop rise pointer-events-auto flex w-full max-w-md items-center gap-2 py-1.5 pl-4 pr-1.5 text-sm ${
              toast.tone === "error" ? "bg-bad-soft text-bad" : "bg-surface text-ink"
            }`}
          >
            <span className="flex-1 py-2">{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                className="min-h-11 rounded-xl px-3 font-bold text-good hover:bg-inset"
                onClick={() => {
                  const { run } = toast.action!;
                  setToast(null);
                  void run();
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
            <button
              type="button"
              aria-label="Fechar aviso"
              className="icon-btn"
              onClick={() => setToast(null)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  const show = useContext(ToastContext);
  if (!show) throw new Error("useToast deve ser usado dentro de ToastProvider.");
  return show;
}
