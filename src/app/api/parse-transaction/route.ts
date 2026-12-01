import { NextResponse } from "next/server";

/**
 * Transcreve áudio com Gemini quando o navegador não tem reconhecimento de voz.
 * A interpretação do texto acontece no cliente, de forma determinística.
 */

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const GEMINI_TIMEOUT_MS = 30_000;
const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/ogg",
  "audio/wav",
  "audio/aac",
  "audio/x-m4a",
]);

const fail = (status: number, message: string) =>
  NextResponse.json({ message }, { status });

/** Sem isso qualquer pessoa na internet gastaria a chave do Gemini. */
async function isAllowed(request: Request): Promise<boolean> {
  const firebaseKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  // Modo local não tem login: só libera em desenvolvimento
  if (!firebaseKey) return process.env.NODE_ENV !== "production";

  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return false;
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }),
      cache: "no-store",
    },
  );
  return response.ok;
}

async function transcribe(apiKey: string, audio: File, mimeType: string): Promise<string> {
  const data = Buffer.from(await audio.arrayBuffer()).toString("base64");
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
    {
      method: "POST",
      // Chave no cabeçalho: na URL ela acabaria em logs
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text: "Transcreva fielmente este áudio em português do Brasil. Escreva valores em dinheiro com números. Responda só com a transcrição.",
              },
              { inline_data: { mime_type: mimeType, data } },
            ],
          },
        ],
        generationConfig: { temperature: 0 },
      }),
    },
  );
  if (!response.ok) throw new Error(`Gemini respondeu ${response.status}`);

  const body = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return (body.candidates?.[0]?.content?.parts ?? [])
    .map((p) => p.text ?? "")
    .join("")
    .trim()
    .slice(0, 500);
}

export async function POST(request: Request) {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return fail(501, "Transcrição desligada: falta a GEMINI_API_KEY no servidor. Digite, que eu entendo.");
  }

  try {
    if (!(await isAllowed(request))) return fail(401, "Entre na conta de novo para usar o áudio.");

    const audio = (await request.formData()).get("audio");
    if (!(audio instanceof File) || audio.size === 0 || audio.size > MAX_AUDIO_BYTES) {
      return fail(400, "Áudio inválido ou maior que 5 MB.");
    }
    const mimeType = audio.type.split(";")[0].trim().toLowerCase();
    if (!ALLOWED_AUDIO_MIMES.has(mimeType)) return fail(400, "Formato de áudio não suportado.");

    const transcript = await transcribe(apiKey, audio, mimeType);
    return transcript
      ? NextResponse.json({ transcript })
      : fail(422, "Não entendi o áudio. Fale mais perto do microfone.");
  } catch (error) {
    console.error("[papi] transcrição", error);
    return fail(502, "Não consegui transcrever agora. Tente de novo ou digite.");
  }
}
