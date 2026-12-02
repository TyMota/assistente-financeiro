import { NextResponse } from "next/server";
import {
  getFirebaseAdminAuth,
  getFirebaseAdminBucket,
  getFirebaseAdminFirestore,
} from "@/lib/firebaseAdmin";

export const runtime = "nodejs";
export const maxDuration = 300;

const failure = (status: number, message: string) =>
  NextResponse.json({ message }, { status });

/** Exclui dados recursivamente, sempre ancorando o caminho no UID verificado. */
export async function POST(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return failure(401, "Entre novamente na sua conta para resetá-la.");

  let auth;
  try {
    auth = getFirebaseAdminAuth();
  } catch {
    return failure(
      503,
      "Credenciais do Firebase Admin ausentes ou inválidas. Configure GOOGLE_APPLICATION_CREDENTIALS ou FIREBASE_SERVICE_ACCOUNT_JSON no servidor e reinicie a aplicação.",
    );
  }

  let uid: string;
  try {
    // A assinatura, emissor, audiência e validade do ID token são verificados.
    // A consulta adicional de revogação chama getUser e exige permissão IAM
    // específica que não é necessária para vincular a operação ao UID autenticado.
    const decoded = await auth.verifyIdToken(token);
    uid = decoded.uid;
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "unknown";
    console.error("[papi] falha ao validar ID token para reset", { code });
    if (code.startsWith("app/") || code === "auth/insufficient-permission") {
      return failure(503, "O servidor não conseguiu validar sua sessão no Firebase. Verifique as credenciais administrativas.");
    }
    return failure(401, "Sua sessão expirou. Entre novamente e tente outra vez.");
  }

  try {
    const firestore = getFirebaseAdminFirestore();
    const bucket = getFirebaseAdminBucket();

    // A operação é idempotente: se um passo falhar, o usuário pode repetir.
    // recursiveDelete usa BulkWriter e remove também subcoleções com muitos docs.
    await firestore.recursiveDelete(firestore.doc(`users/${uid}`));

    // Arquivos de perfil/mídia devem estar isolados em um desses prefixos.
    if (bucket) {
      for (const prefix of [`users/${uid}/`, `${uid}/`]) {
        await bucket.deleteFiles({ prefix, force: true });
      }
    }

    // A conta de autenticação é intencionalmente mantida.
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[papi] falha ao resetar dados da conta", error);
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code: unknown }).code)
        : "";
    if (
      code.startsWith("app/") ||
      code === "7" ||
      code === "16" ||
      code === "PERMISSION_DENIED" ||
      code === "UNAUTHENTICATED"
    ) {
      return failure(
        503,
        "O servidor não tem credenciais ou permissões para apagar dados no Firestore/Storage. Configure o Firebase Admin e as permissões do projeto.",
      );
    }
    return failure(
      500,
      "Não foi possível concluir a limpeza dos dados. Tente novamente; a operação pode ser repetida com segurança.",
    );
  }
}
