"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eraser, Mic, Pencil, SendHorizontal, Square, X } from "lucide-react";
import { PapiFace, Sticker } from "@/components/Papi";
import { useAppData } from "@/contexts/AppDataContext";
import { useAssistant } from "@/contexts/AssistantContext";
import { useAuth } from "@/contexts/AuthContext";
import { getCategoryVisual } from "@/lib/categoryMeta";
import { getQuickReplies } from "@/lib/conversationEngine";
import { formatDayLabel } from "@/lib/format";
import { getCategoryLabel, Transaction } from "@/lib/types";
import { useVoiceInput } from "@/lib/useVoiceInput";

/** O que dá para pedir, à vista de todos enquanto a conversa está vazia. */
const EXAMPLES = [
  { label: "Gastei", text: "Pastel 5, uber 22" },
  { label: "Recebi", text: "Recebi 3.000 de salário" },
  { label: "Parcelei", text: "Tênis 300 em 3x" },
  { label: "Posso gastar?", text: "Quanto posso gastar?" },
  { label: "Todo mês", text: "Netflix 45 todo mês" },
  { label: "Vai vencer", text: "O que vence essa semana?" },
];

function Receipt({ tx, onNavigate }: { tx: Transaction; onNavigate?: () => void }) {
  const { money } = useAppData();
  const Icon = getCategoryVisual(tx.category).icon;
  return (
    <Link
      href={`/lancamentos/${tx.id}`}
      onClick={onNavigate}
      className="mt-1.5 flex items-center gap-2.5 rounded-xl border-2 border-dashed border-navy/40 bg-white px-3 py-2 text-[13px] text-navy hover:border-navy"
    >
      <Icon className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate">{tx.description}</span>
        <span className="block text-sm font-bold tabular-nums">
          {tx.type === "income" ? "+" : "−"} {money(tx.amountCents)}
        </span>
        <span className="block truncate text-navy/75">
          {getCategoryLabel(tx.category)} · {formatDayLabel(tx.date)}
        </span>
      </span>
      <Pencil className="h-4 w-4 shrink-0" aria-label="Editar" />
    </Link>
  );
}

export function ChatPanel({
  className = "",
  threadClassName = "",
  autoFocus = false,
  onNavigate,
}: {
  className?: string;
  threadClassName?: string;
  autoFocus?: boolean;
  onNavigate?: () => void;
}) {
  const { messages, question, processing, error, setError, send, clear } = useAssistant();
  const { getToken } = useAuth();
  const [input, setInput] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const busy = processing || transcribing;

  const submit = (text: string) => {
    if (!text.trim() || busy) return;
    setInput("");
    void send(text);
  };

  async function transcribe(blob: Blob, mimeType: string) {
    setTranscribing(true);
    try {
      const form = new FormData();
      const extension = mimeType.includes("mp4") ? "m4a" : "webm";
      form.append("audio", new File([blob], `audio.${extension}`, { type: mimeType }));
      const token = await getToken();
      const res = await fetch("/api/parse-transaction", {
        method: "POST",
        body: form,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      const data = (await res.json()) as { transcript?: string; message?: string };
      if (!res.ok || !data.transcript) {
        throw new Error(data.message ?? "Não consegui transcrever o áudio.");
      }
      setTranscribing(false);
      void send(data.transcript);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não consegui transcrever o áudio.");
      setTranscribing(false);
    }
  }

  const voice = useVoiceInput({
    onPartial: setInput,
    onText: (text) => {
      setInput("");
      void send(text);
    },
    onAudio: (blob, mime) => void transcribe(blob, mime),
    onError: setError,
  });

  // Rola só a conversa, nunca a página
  useEffect(() => {
    thread.current?.scrollTo({ top: thread.current.scrollHeight });
  }, [messages, processing]);

  const quickReplies = busy ? [] : getQuickReplies(question);
  const timer = `${Math.floor(voice.seconds / 60)}:${String(voice.seconds % 60).padStart(2, "0")}`;

  const isEmpty = messages.length === 0;
  const bubble =
    "min-w-0 rounded-2xl border-2 border-navy px-4 py-2.5 text-[15px] leading-relaxed text-navy";

  // Cores fixas da marca: o palco do Papi é vivo no claro e no escuro
  return (
    <div className={`flex min-h-0 flex-col bg-teal ${className}`}>
      <div
        ref={thread}
        aria-live="polite"
        className={`min-h-0 flex-1 chat-thread space-y-3 overflow-y-auto p-4 sm:p-5 ${threadClassName}`}
      >
        <div className="flex items-end gap-2">
          <PapiFace size={44} />
          <p className={`${bubble} rounded-bl-sm bg-cream`}>
            Diga aí o que você aprontou, do seu jeito. Anotar é de graça, o comentário também.
          </p>
        </div>

        {isEmpty ? (
          <div className="grid grid-cols-2 gap-3 pt-2 sm:grid-cols-3">
            {EXAMPLES.map(({ label, text }, i) => (
              <button
                key={text}
                type="button"
                disabled={busy}
                onClick={() => submit(text)}
                className={`min-h-[76px] rounded-2xl lg:min-h-[96px] border-2 border-navy bg-cream px-3 py-2 text-left text-navy shadow-[3px_3px_0_#081f38] transition-transform hover:-translate-y-0.5 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none ${
                  i > 3 ? "max-sm:hidden" : ""
                }`}
              >
                <span className="block text-xs">{label}</span>
                <span className="block text-sm font-bold leading-snug lg:text-base">{text}</span>
              </button>
            ))}
          </div>
        ) : null}

        {messages.map((msg) =>
          msg.role === "user" ? (
            <div key={msg.id} className="flex justify-end">
              <p className={`${bubble} max-w-[85%] break-words rounded-br-sm bg-gold`}>{msg.text}</p>
            </div>
          ) : (
            <div key={msg.id} className="rise flex items-end gap-2">
              <PapiFace size={44} />
              <div className={`${bubble} max-w-[85%] rounded-bl-sm bg-cream`}>
                <p className="whitespace-pre-line break-words">{msg.text}</p>
                {msg.receipts?.slice(0, 5).map((tx) => (
                  <Receipt key={tx.id} tx={tx} onNavigate={onNavigate} />
                ))}
              </div>
            </div>
          ),
        )}

        {busy ? (
          <div className="flex items-end gap-2" role="status">
            <PapiFace size={44} className="wiggle" />
            <span className={`${bubble} rounded-bl-sm bg-cream`}>
              {transcribing ? "Ouvindo sua confissão..." : "Peraê, tô julgando..."}
            </span>
          </div>
        ) : null}
      </div>

      <div className="space-y-3 border-t-2 border-navy bg-navy p-3 text-cream sm:p-4">
        {error ? (
          <p role="alert" className="rounded-xl bg-[#ffe0db] px-3 py-2 text-sm text-[#b3221f]">
            {error}
          </p>
        ) : null}

        {quickReplies.length > 0 ? (
          <div className="no-scrollbar -mx-3 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:flex-wrap sm:px-0">
            {quickReplies.map((option) => (
              <button
                key={option}
                type="button"
                className="min-h-11 shrink-0 rounded-full border-2 border-gold px-4 text-sm font-bold text-gold hover:bg-gold hover:text-navy"
                onClick={() => submit(option)}
              >
                {option}
              </button>
            ))}
          </div>
        ) : null}

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submit(input);
          }}
        >
          <input
            data-autofocus={autoFocus || undefined}
            type="text"
            value={input}
            maxLength={500}
            readOnly={voice.recording}
            autoComplete="off"
            enterKeyHint="send"
            onChange={(e) => setInput(e.target.value)}
            placeholder={voice.recording ? "Diga..." : "Gastou com quê?"}
            aria-label="Mensagem para o Papi"
            className="min-h-[60px] min-w-0 flex-1 rounded-2xl border-[3px] border-gold bg-cream px-4 text-lg text-navy outline-none placeholder:text-navy/60 focus:border-white focus:ring-4 focus:ring-gold/50"
          />
          {voice.recording ? (
            <>
              <span className="text-sm font-bold tabular-nums text-gold" role="timer">
                {timer}
              </span>
              <button
                type="button"
                aria-label="Cancelar gravação"
                className="flex h-[60px] w-11 shrink-0 items-center justify-center rounded-2xl hover:bg-white/10"
                onClick={() => {
                  voice.cancel();
                  setInput("");
                }}
              >
                <X className="h-6 w-6" />
              </button>
              <button
                type="button"
                aria-label="Terminar e enviar"
                className="flex h-[60px] w-[60px] shrink-0 items-center justify-center rounded-2xl bg-coral text-navy"
                onClick={voice.stop}
              >
                <Square className="h-5 w-5 fill-current" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                aria-label="Falar"
                title="Falar"
                disabled={busy}
                className="flex h-[60px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-teal text-navy hover:bg-[#14bfba] disabled:opacity-60 sm:w-[60px]"
                onClick={voice.start}
              >
                <Mic className="h-6 w-6" />
              </button>
              <button
                type="submit"
                aria-label="Enviar"
                aria-disabled={busy || !input.trim()}
                className="flex h-[60px] w-[52px] shrink-0 items-center justify-center rounded-2xl bg-gold text-navy hover:bg-[#ffc64d] sm:w-[60px]"
              >
                <SendHorizontal className="h-6 w-6" />
              </button>
            </>
          )}
        </form>
        {isEmpty ? null : (
          <button
            type="button"
            className="inline-flex min-h-8 items-center gap-1.5 text-xs text-cream/80 hover:text-cream"
            onClick={clear}
          >
            <Eraser className="h-3.5 w-3.5" aria-hidden />
            Limpar conversa (os lançamentos ficam)
          </button>
        )}
      </div>
    </div>
  );
}

/** O Papi em destaque: dono do topo do resumo. */
export function PapiStage({ greeting }: { greeting: string }) {
  const { messages, processing } = useAssistant();
  const isEmpty = messages.length === 0;
  return (
    <section
      aria-label="Conversa com o Papi"
      className="pop relative flex flex-col overflow-hidden bg-teal lg:h-[calc(100dvh-7.5rem)] lg:max-h-[680px] lg:min-h-[540px]"
    >
      <header className="relative flex items-center gap-3 border-b-2 border-navy bg-gold px-4 py-2.5 text-navy sm:gap-5 sm:px-6">
        <PapiFace
          key={messages.length}
          size={isEmpty ? 132 : 72}
          priority
          className={`${isEmpty ? "max-sm:!h-24 max-sm:!w-24" : ""} ${processing || !isEmpty ? "wiggle" : ""}`}
        />
        <div className="min-w-0 flex-1">
          <p className={`text-sm ${isEmpty ? "" : "max-sm:hidden"}`}>
            <strong>Papi</strong>, gerente do caos, sem paciência
          </p>
          <h2 className={`mt-0.5 min-h-[1.25em] font-bold leading-tight ${
              isEmpty ? "text-xl sm:text-2xl xl:text-[28px]" : "text-base sm:text-lg"
            }`}>
            {greeting}
          </h2>
        </div>
        {isEmpty ? (
          <Sticker name="exclama" width={76} className="hidden shrink-0 xl:block" />
        ) : null}
      </header>
      <ChatPanel className="flex-1" threadClassName={isEmpty ? "" : "max-lg:max-h-[max(180px,calc(100dvh-29rem))]"} />
    </section>
  );
}
