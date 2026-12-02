"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAppData } from "@/contexts/AppDataContext";
import { useAuth } from "@/contexts/AuthContext";
import {
  INITIAL_CONVERSATION,
  processAssistantMessage,
  type ConversationState,
  type PendingQuestion,
} from "@/lib/conversationEngine";
import type { Transaction } from "@/lib/types";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  receipts?: Transaction[];
}

interface AssistantValue {
  messages: ChatMessage[];
  question: PendingQuestion | null;
  processing: boolean;
  error: string | null;
  setError: (message: string | null) => void;
  send: (text: string) => Promise<void>;
  clear: () => void;
  /** Painel flutuante (celular e páginas sem chat embutido) */
  open: boolean;
  setOpen: (open: boolean) => void;
}

const AssistantContext = createContext<AssistantValue | null>(null);
const MAX_MESSAGES = 60;
const storageKey = (uid: string) => `papi-chat-${uid}`;

interface Session {
  messages: ChatMessage[];
  conversation: ConversationState;
}

const EMPTY: Session = { messages: [], conversation: INITIAL_CONVERSATION };

function loadSession(uid: string): Session {
  try {
    const raw = window.sessionStorage.getItem(storageKey(uid));
    return raw ? (JSON.parse(raw) as Session) : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function AssistantProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { notifyChange } = useAppData();
  const uid = user?.uid ?? null;

  const [session, setSession] = useState<Session>(EMPTY);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  // Referências: callbacks de voz chegam tarde e precisam do estado atual
  const sessionRef = useRef(session);
  const processingRef = useRef(false);
  const uidRef = useRef(uid);
  uidRef.current = uid;

  const update = useCallback((next: Session, owner: string) => {
    sessionRef.current = next;
    setSession(next);
    try {
      window.sessionStorage.setItem(storageKey(owner), JSON.stringify(next));
    } catch {
      // Sem armazenamento: a conversa só não sobrevive a recarregar a página
    }
  }, []);

  // Cada conta vê só a própria conversa
  useEffect(() => {
    const next = uid ? loadSession(uid) : EMPTY;
    sessionRef.current = next;
    setSession(next);
    setError(null);
    setOpen(false);
  }, [uid]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      const owner = uidRef.current;
      if (!text || !owner || processingRef.current) return;

      processingRef.current = true;
      setProcessing(true);
      setError(null);
      const append = (message: Omit<ChatMessage, "id">, conversation?: ConversationState) => {
        const current = sessionRef.current;
        update(
          {
            messages: [
              ...current.messages,
              { ...message, id: `${Date.now()}_${current.messages.length}` },
            ].slice(-MAX_MESSAGES),
            conversation: conversation ?? current.conversation,
          },
          owner,
        );
      };

      append({ role: "user", text });
      try {
        const result = await processAssistantMessage({
          uid: owner,
          rawText: text,
          state: sessionRef.current.conversation,
        });
        if (uidRef.current !== owner) return;
        append(
          { role: "assistant", text: result.reply, receipts: result.receipts },
          result.nextState,
        );
        if (result.mutated) notifyChange();
      } catch (err) {
        console.error("[papi]", err);
        setError(
          err instanceof Error
            ? err.message
            : "Deu ruim aqui e não salvei. Tente de novo.",
        );
        // Uma ação em vários passos pode ter gravado parte: mostra o estado real
        notifyChange();
      } finally {
        processingRef.current = false;
        setProcessing(false);
      }
    },
    [notifyChange, update],
  );

  const clear = useCallback(() => {
    const owner = uidRef.current;
    sessionRef.current = EMPTY;
    setSession(EMPTY);
    if (owner) {
      try {
        window.sessionStorage.removeItem(storageKey(owner));
      } catch {
        // A conversa também foi removida da memória desta sessão.
      }
    }
    setError(null);
  }, []);

  const value = useMemo<AssistantValue>(
    () => ({
      messages: session.messages,
      question: session.conversation.question,
      processing,
      error,
      setError,
      send,
      clear,
      open,
      setOpen,
    }),
    [session, processing, error, send, clear, open],
  );

  return <AssistantContext.Provider value={value}>{children}</AssistantContext.Provider>;
}

export function useAssistant(): AssistantValue {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error("useAssistant deve ser usado dentro de AssistantProvider.");
  return ctx;
}
