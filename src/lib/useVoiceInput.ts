"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface SpeechRecognitionEventLike {
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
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

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const AUDIO_MIMES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg"];

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === "undefined") return "";
  return AUDIO_MIMES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
}

type Mode = "idle" | "speech" | "media";

/**
 * Voz para texto: reconhecimento do navegador quando existe;
 * senão grava e manda transcrever no servidor.
 */
export function useVoiceInput(handlers: {
  onPartial: (text: string) => void;
  onText: (text: string) => void;
  onAudio: (blob: Blob, mimeType: string) => void;
  onError: (message: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("idle");
  const [seconds, setSeconds] = useState(0);
  const recognition = useRef<SpeechRecognitionLike | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const cancelled = useRef(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (mode === "idle") {
      setSeconds(0);
      return;
    }
    const timer = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  const stopAll = useCallback((cancel: boolean) => {
    cancelled.current = cancel;
    if (cancel) recognition.current?.abort();
    else recognition.current?.stop();
    if (recorder.current && recorder.current.state !== "inactive") {
      recorder.current.stop();
    }
  }, []);

  useEffect(
    () => () => {
      stopAll(true);
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [stopAll],
  );

  function startSpeech(Ctor: SpeechRecognitionCtor): boolean {
    try {
      const instance = new Ctor();
      let transcript = "";
      let failed = false;
      instance.lang = "pt-BR";
      instance.interimResults = true;
      instance.continuous = true;
      instance.onresult = (event) => {
        transcript = Array.from(event.results, (r) => r[0].transcript)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();
        handlersRef.current.onPartial(transcript);
      };
      instance.onerror = ({ error }) => {
        if (error === "aborted") return;
        failed = true;
        handlersRef.current.onError(
          error === "not-allowed" || error === "service-not-allowed"
            ? "O microfone tá bloqueado. Libere nas permissões do navegador."
            : "Não ouvi direito. Fale pra fora ou digite aí.",
        );
      };
      instance.onend = () => {
        recognition.current = null;
        setMode("idle");
        if (!cancelled.current && !failed && transcript) {
          handlersRef.current.onText(transcript);
        }
      };
      instance.start();
      recognition.current = instance;
      setMode("speech");
      return true;
    } catch {
      return false;
    }
  }

  async function startRecorder() {
    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      handlersRef.current.onError("Este navegador não grava áudio. Digite, que eu entendo.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMime();
      const instance = new MediaRecorder(media, mimeType ? { mimeType } : undefined);
      const chunks: Blob[] = [];
      instance.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      instance.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        stream.current = null;
        recorder.current = null;
        setMode("idle");
        const type = instance.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunks, { type });
        if (!cancelled.current && blob.size > 0) {
          handlersRef.current.onAudio(blob, type);
        }
      };
      instance.start();
      stream.current = media;
      recorder.current = instance;
      setMode("media");
    } catch {
      handlersRef.current.onError("Não consegui usar o microfone.");
    }
  }

  return {
    recording: mode !== "idle",
    seconds,
    start: () => {
      cancelled.current = false;
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor || !startSpeech(Ctor)) void startRecorder();
    },
    stop: () => stopAll(false),
    cancel: () => stopAll(true),
  };
}
