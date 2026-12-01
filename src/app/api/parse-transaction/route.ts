import { NextResponse } from "next/server";
import { getTodayDateString, isValidDateString } from "@/lib/format";
import { parseNaturalTransaction } from "@/lib/naturalParser";
import { CATEGORIES, TransactionStatus, TransactionType } from "@/lib/types";

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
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

function sanitizeAiResult(
  raw: Record<string, unknown>,
  fallbackText: string,
) {
  const type: TransactionType = raw.type === "income" ? "income" : "expense";
  const validCategories = CATEGORIES.filter((c) => c.type === type).map(
    (c) => c.id,
  );
  const rawCategory = String(raw.category ?? "");
  const category = validCategories.includes(rawCategory)
    ? rawCategory
    : type === "income"
      ? "other_income"
      : "other_expense";

  const amountCents =
    typeof raw.amountCents === "number" &&
    Number.isFinite(raw.amountCents) &&
    raw.amountCents > 0
      ? Math.round(raw.amountCents)
      : 0;

  const rawDate = String(raw.date ?? "");
  const date = isValidDateString(rawDate) ? rawDate : getTodayDateString();
  const status: TransactionStatus =
    raw.status === "pending" ? "pending" : "paid";
  const description =
    String(raw.description ?? "").trim().slice(0, 120) ||
    fallbackText.slice(0, 60) ||
    "Lançamento";
  const transcript = String(raw.transcript ?? fallbackText).trim();

  return {
    description,
    amountCents,
    type,
    category,
    date,
    status,
    transcript,
    confidence: amountCents > 0 ? ("high" as const) : ("low" as const),
  };
}

async function callGemini(params: {
  apiKey: string;
  text?: string;
  audioBase64?: string;
  audioMimeType?: string;
}) {
  const today = getTodayDateString();
  const categoryList = CATEGORIES.map(
    (c) => `${c.id} (${c.type}: ${c.label})`,
  ).join(", ");

  const prompt = [
    `Você é um extrator de lançamentos financeiros pessoais em português do Brasil.`,
    `Data de hoje: ${today}.`,
    `Categorias válidas: ${categoryList}.`,
    `Extraia da mensagem (ou áudio) do usuário um JSON com exatamente estes campos:`,
    `- transcript: string (transcrição fiel do áudio ou o texto original)`,
    `- description: string (descrição curta e clara, máx 60 caracteres)`,
    `- amountCents: number (valor inteiro positivo em centavos; 0 se não informado)`,
    `- type: "income" | "expense"`,
    `- category: um dos ids da lista de categorias válidas compatível com type`,
    `- date: string YYYY-MM-DD (use ${today} se não mencionada; resolva "ontem", "hoje", "amanhã")`,
    `- status: "paid" | "pending" (use "pending" se disser pendente/a pagar/vou pagar/vence)`,
  ].join("\n");

  const parts: Array<Record<string, unknown>> = [{ text: prompt }];

  if (params.text) {
    parts.push({ text: `Entrada do usuário: "${params.text}"` });
  }
  if (params.audioBase64 && params.audioMimeType) {
    parts.push({
      inline_data: {
        mime_type: params.audioMimeType,
        data: params.audioBase64,
      },
    });
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(params.apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    },
  );

  if (!response.ok) {
    throw new Error("Falha ao consultar serviço de interpretação.");
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!jsonText) {
    throw new Error("Resposta vazia do modelo.");
  }

  const parsed = JSON.parse(jsonText) as Record<string, unknown>;
  return sanitizeAiResult(parsed, params.text ?? "");
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim() || "";
    const contentType = request.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const audio = formData.get("audio");
      const text = String(formData.get("text") ?? "").trim();

      if (audio instanceof File) {
        if (audio.size === 0 || audio.size > MAX_AUDIO_BYTES) {
          return NextResponse.json(
            { message: "Áudio inválido ou maior que 5 MB." },
            { status: 400 },
          );
        }

        const baseMime = audio.type.split(";")[0].trim().toLowerCase();
        if (!ALLOWED_AUDIO_MIMES.has(baseMime)) {
          return NextResponse.json(
            { message: "Formato de áudio não suportado." },
            { status: 400 },
          );
        }

        if (!apiKey) {
          return NextResponse.json(
            {
              code: "AI_NOT_CONFIGURED",
              message:
                "Para transcrever áudio gravado pelo servidor, configure GEMINI_API_KEY no .env.local.",
            },
            { status: 501 },
          );
        }

        const buffer = Buffer.from(await audio.arrayBuffer());
        const draft = await callGemini({
          apiKey,
          audioBase64: buffer.toString("base64"),
          audioMimeType: baseMime,
        });
        return NextResponse.json({ source: "gemini", draft });
      }

      if (!text) {
        return NextResponse.json(
          { message: "Envie um texto ou áudio." },
          { status: 400 },
        );
      }

      if (apiKey) {
        const draft = await callGemini({ apiKey, text });
        return NextResponse.json({ source: "gemini", draft });
      }

      return NextResponse.json({
        source: "local",
        draft: { ...parseNaturalTransaction(text), transcript: text },
      });
    }

    const body = (await request.json()) as { text?: unknown };
    const text = typeof body.text === "string" ? body.text.trim() : "";

    if (!text) {
      return NextResponse.json(
        { message: "Digite uma frase para interpretar." },
        { status: 400 },
      );
    }

    if (apiKey) {
      try {
        const draft = await callGemini({ apiKey, text });
        return NextResponse.json({ source: "gemini", draft });
      } catch {
        // Fallback determinístico caso a API falhe
      }
    }

    return NextResponse.json({
      source: "local",
      draft: { ...parseNaturalTransaction(text), transcript: text },
    });
  } catch {
    return NextResponse.json(
      { message: "Não foi possível interpretar a mensagem." },
      { status: 500 },
    );
  }
}
