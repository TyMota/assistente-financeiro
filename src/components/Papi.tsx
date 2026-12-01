import Image from "next/image";
import type { ChaosLevel } from "@/lib/finance";

/** Rosto do mascote. O guia pede 64 px ou mais; abaixo disso use o ícone. */
export function PapiFace({
  size = 64,
  className = "",
  priority = false,
}: {
  size?: number;
  className?: string;
  priority?: boolean;
}) {
  return (
    <Image
      src={size < 48 ? "/icons/icon-192.png" : "/brand/papi-rosto.webp"}
      alt=""
      aria-hidden
      width={size}
      height={size}
      priority={priority}
      className={`shrink-0 object-contain ${size < 48 ? "rounded-full" : ""} ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

const STICKERS = {
  nota: [195, 178],
  boleto: [193, 171],
  fogo: [198, 223],
  furacao: [170, 192],
  exclama: [200, 163],
} as const;

export type StickerName = keyof typeof STICKERS;

/** Adesivos recortados da ilustração do kit. Sempre decorativos. */
export function Sticker({
  name,
  width,
  className = "",
}: {
  name: StickerName;
  width: number;
  className?: string;
}) {
  const [w, h] = STICKERS[name];
  const height = Math.round((width * h) / w);
  return (
    <Image
      src={`/brand/sticker-${name}.webp`}
      alt=""
      aria-hidden
      width={width}
      height={height}
      className={`pointer-events-none select-none ${className}`}
      style={{ width, height }}
    />
  );
}

export const CHAOS_STICKER: Record<ChaosLevel, StickerName> = {
  empty: "boleto",
  calm: "nota",
  sweating: "exclama",
  smoking: "furacao",
  fire: "fogo",
};
