"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Send, Sparkles, Square, X } from "lucide-react";
import {
  ConversationState,
  processAssistantMessage,
} from "@/lib/conversationEngine";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
}

interface SpeechRecognitionAlternative {
  transcript: string;
}

interface SpeechRecognitionResult {
  isFinal: boolean;
  0: SpeechRecognitionAlternative;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResult>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechRecognitionCtor():
  | (new () => SpeechRecognitionLike)
  | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = [
    "audio/mp4",
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg",
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

export function QuickAssistant({
  uid,
  onSaved,
}: {
  uid: string;
  onSaved: () => void;
}) {
  const [inputText, setInputText] = useState("");
  const [processing, setProcessing] = useState(false);
  const [recordingMode, setRecordingMode] = useState<
    "idle" | "speech" | "media"
  >("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [convState, setConvState] = useState<ConversationState>({
    lastTransaction: null,
    pendingQuestion: null,
  });

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechTranscriptRef = useRef("");
  const cancelledRef = useRef(false);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (recordingMode === "idle") {
      setRecordingSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [recordingMode]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
      mediaRecorderRef.current?.stop();
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function handleSendText(raw: string) {
    const trimmed = raw.trim();
    if (!trimmed || processing) return;

    setError(null);
    setInputText("");
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setProcessing(true);

    try {
      const result = await processAssistantMessage({
        uid,
        rawText: trimmed,
        state: convState,
      });
      setConvState(result.nextState);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: "assistant",
          text: result.reply,
        },
      ]);
      if (result.mutated) {
        onSaved();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não foi possível processar sua mensagem.",
      );
    } finally {
      setProcessing(false);
    }
  }

  async function handleAudioBlob(blob: Blob, mimeType: string) {
    setProcessing(true);
    setError(null);
    try {
      const ext = mimeType.includes("mp4") ? "m4a" : "webm";
      const file = new File([blob], `audio.${ext}`, {
        type: mimeType || "audio/webm",
      });
      const formData = new FormData();
      formData.append("audio", file);

      const res = await fetch("/api/parse-transaction", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        draft?: { transcript?: string };
        message?: string;
      };
      if (!res.ok || !data.draft?.transcript) {
        throw new Error(data.message ?? "Não foi possível transcrever o áudio.");
      }

      setProcessing(false);
      await handleSendText(data.draft.transcript);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao processar o áudio.",
      );
      setProcessing(false);
    }
  }

  async function startVoiceInput() {
    setError(null);
    cancelledRef.current = false;

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const recognition = new SpeechCtor();
        recognition.lang = "pt-BR";
        recognition.interimResults = true;
        recognition.continuous = true;
        speechTranscriptRef.current = "";

        recognition.onresult = (event) => {
          let combined = "";
          for (let i = 0; i < event.results.length; i++) {
            combined += event.results[i][0].transcript + " ";
          }
          const clean = combined.trim();
          speechTranscriptRef.current = clean;
          setInputText(clean);
        };

        recognition.onerror = (ev) => {
          if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
            setError("Permissão do microfone negada.");
          } else if (ev.error !== "aborted") {
            setError("Não foi possível captar sua voz. Tente novamente.");
          }
          setRecordingMode("idle");
        };

        recognition.onend = () => {
          setRecordingMode("idle");
          const finalText = speechTranscriptRef.current.trim();
          if (!cancelledRef.current && finalText) {
            void handleSendText(finalText);
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
        setRecordingMode("speech");
        return;
      } catch {
        // Fallback para MediaRecorder
      }
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError("Gravação de áudio não suportada neste navegador.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;
        setRecordingMode("idle");
        if (cancelledRef.current) return;
        const finalMime = recorder.mimeType || mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: finalMime });
        if (blob.size > 0) {
          void handleAudioBlob(blob, finalMime);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordingMode("media");
    } catch {
      setError("Não foi possível acessar o microfone.");
    }
  }

  function stopVoiceInput() {
    if (recordingMode === "speech") {
      recognitionRef.current?.stop();
    } else if (recordingMode === "media") {
      mediaRecorderRef.current?.stop();
    }
  }

  function cancelVoiceInput() {
    cancelledRef.current = true;
    if (recordingMode === "speech") {
      recognitionRef.current?.abort();
    } else if (recordingMode === "media") {
      mediaRecorderRef.current?.stop();
    }
    setRecordingMode("idle");
    setInputText("");
  }

  const formattedTimer = `${Math.floor(recordingSeconds / 60)}:${String(
    recordingSeconds % 60,
  ).padStart(2, "0")}`;

  const quickReplies =
    convState.pendingQuestion?.kind === "ask_if_installment"
      ? ["Não", "Sim", "2x", "3x", "4x"]
      : convState.pendingQuestion?.kind === "ask_installment_count"
        ? ["2x", "3x", "4x", "6x", "10x"]
        : convState.pendingQuestion?.kind === "ask_scope_amount" ||
            convState.pendingQuestion?.kind === "ask_scope_delete"
          ? ["Só a parcela", "A compra completa"]
          : null;

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Assistente por conversa
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Digite ou fale e o lançamento é salvo na hora
            </p>
          </div>
        </div>
        {messages.length > 0 ? (
          <button
            type="button"
            onClick={() => {
              setMessages([]);
              setConvState({ lastTransaction: null, pendingQuestion: null });
              setError(null);
            }}
            className="text-xs font-medium text-slate-400 active:text-slate-700 dark:active:text-slate-200"
          >
            Limpar
          </button>
        ) : null}
      </div>

      {/* Histórico curto da conversa */}
      {messages.length > 0 ? (
        <div
          aria-live="polite"
          className="mb-3 max-h-56 space-y-2 overflow-y-auto rounded-xl bg-slate-50 p-3 dark:bg-slate-950/60"
        >
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                  msg.role === "user"
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
                }`}
              >
                {msg.text}
              </div>
            </div>
          ))}
          <div ref={threadEndRef} />
        </div>
      ) : null}

      {/* Respostas rápidas contextuais */}
      {quickReplies && !processing ? (
        <div className="mb-2.5 flex flex-wrap gap-1.5">
          {quickReplies.map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => void handleSendText(opt)}
              className="min-h-9 rounded-full border border-emerald-200 bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 active:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
            >
              {opt}
            </button>
          ))}
        </div>
      ) : null}

      {/* Barra de texto + áudio */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSendText(inputText);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={processing || recordingMode === "media"}
          placeholder='Ex: "Pastel 5" ou "Tênis 300 em 3x"'
          aria-label="Mensagem para o assistente financeiro"
          className="min-h-12 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 text-base text-slate-900 outline-none transition-colors focus:border-emerald-600 focus:bg-white focus:ring-2 focus:ring-emerald-600/20 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder-slate-400 dark:focus:bg-slate-900"
        />

        {recordingMode === "idle" ? (
          <>
            <button
              type="button"
              onClick={startVoiceInput}
              disabled={processing}
              aria-label="Gravar áudio"
              title="Falar lançamento"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-700 active:bg-slate-200 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:active:bg-slate-700"
            >
              <Mic className="h-5 w-5" />
            </button>
            <button
              type="submit"
              disabled={processing || !inputText.trim()}
              aria-label="Enviar mensagem"
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-xs active:bg-emerald-700 disabled:opacity-50"
            >
              <Send className="h-5 w-5" />
            </button>
          </>
        ) : (
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-rose-600" />
              {formattedTimer}
            </span>
            <button
              type="button"
              onClick={cancelVoiceInput}
              aria-label="Cancelar gravação"
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <X className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={stopVoiceInput}
              aria-label="Concluir gravação"
              className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-600 text-white active:bg-rose-700"
            >
              <Square className="h-4 w-4 fill-current" />
            </button>
          </div>
        )}
      </form>

      {processing ? (
        <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          Registrando...
        </p>
      ) : messages.length === 0 && recordingMode === "idle" ? (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {[
            "Pastel 5",
            "Comprei um tênis por 250",
            "Recebi 3.000 de salário",
            "Uber 22 ontem",
          ].map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => void handleSendText(example)}
              className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 active:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:active:bg-slate-700"
            >
              {example}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
        >
          {error}
        </div>
      ) : null}
    </section>
  );
}
