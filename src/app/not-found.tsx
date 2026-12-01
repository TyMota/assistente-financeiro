import Link from "next/link";
import { Sticker } from "@/components/Papi";

export default function NotFound() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <Sticker name="furacao" width={120} />
      <h1 className="text-2xl font-bold">Essa página sumiu igual salário</h1>
      <p className="max-w-sm text-sm text-ink-2">Não tem nada nesse endereço. Nem boleto, acredite.</p>
      <Link href="/" className="btn btn-primary">
        Voltar pro resumo
      </Link>
    </main>
  );
}
