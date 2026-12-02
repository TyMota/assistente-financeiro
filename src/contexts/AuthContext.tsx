"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type Auth,
} from "firebase/auth";
import { getFirebaseAuth, isFirebaseConfigured } from "@/lib/firebase";

export interface AppUser {
  uid: string;
  email: string | null;
  /** Dados só neste navegador, sem Firebase */
  isLocal: boolean;
}

interface AuthContextValue {
  user: AppUser | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  /** Só existe quando o Firebase não está configurado */
  enterLocal: () => void;
  logout: () => Promise<void>;
  /** Token para chamadas à nossa API; null no modo local */
  getToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);
const LOCAL_SESSION_KEY = "papi-local-session";
const LOCAL_USER: AppUser = { uid: "local", email: null, isLocal: true };

function requireAuth(): Auth {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error("Firebase não configurado.");
  return auth;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      try {
        if (window.localStorage.getItem(LOCAL_SESSION_KEY)) setUser(LOCAL_USER);
      } catch {
        // Armazenamento bloqueado: segue para a tela de entrada
      }
      setLoading(false);
      return;
    }

    void getRedirectResult(auth).catch(() => {
      // Erros de redirect aparecem quando o usuário tentar novamente
    });

    return onAuthStateChanged(auth, (firebaseUser) => {
      setUser(
        firebaseUser
          ? { uid: firebaseUser.uid, email: firebaseUser.email, isLocal: false }
          : null,
      );
      setLoading(false);
    });
  }, []);

  async function signInWithGoogle() {
    const auth = requireAuth();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await signInWithPopup(auth, provider);
    } catch (error) {
      if (errorCode(error) === "auth/popup-blocked") {
        await signInWithRedirect(auth, provider);
        return;
      }
      throw error;
    }
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        configured: isFirebaseConfigured,
        signIn: async (email, password) => {
          await signInWithEmailAndPassword(requireAuth(), email.trim(), password);
        },
        signUp: async (email, password) => {
          await createUserWithEmailAndPassword(requireAuth(), email.trim(), password);
        },
        signInWithGoogle,
        resetPassword: (email) => sendPasswordResetEmail(requireAuth(), email.trim()),
        enterLocal: () => {
          if (isFirebaseConfigured) return;
          window.localStorage.setItem(LOCAL_SESSION_KEY, "1");
          setUser(LOCAL_USER);
        },
        logout: async () => {
          const auth = getFirebaseAuth();
          if (auth) {
            await signOut(auth);
          } else {
            window.localStorage.removeItem(LOCAL_SESSION_KEY);
            setUser(null);
          }
        },
        getToken: async (forceRefresh = false) =>
          (await getFirebaseAuth()?.currentUser?.getIdToken(forceRefresh)) ?? null,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  return ctx;
}

function errorCode(error: unknown): string {
  return typeof error === "object" && error !== null && "code" in error
    ? String((error as { code: unknown }).code)
    : "";
}

const AUTH_MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/wrong-password": "E-mail ou senha incorretos.",
  "auth/user-not-found": "E-mail ou senha incorretos.",
  "auth/invalid-email": "Esse e-mail tá estranho. Confira aí.",
  "auth/email-already-in-use": "Este e-mail já tem conta. Tente entrar.",
  "auth/weak-password": "Senha fraca: use pelo menos 6 caracteres.",
  "auth/too-many-requests": "Muitas tentativas. Espere uns minutos e volte.",
  "auth/network-request-failed": "Sem internet. Confira sua rede.",
  "auth/popup-closed-by-user": "Login com Google cancelado.",
  "auth/cancelled-popup-request": "Login com Google cancelado.",
  "auth/account-exists-with-different-credential":
    "Já existe uma conta com este e-mail usando outro método de login.",
};

export function mapFirebaseAuthError(error: unknown): string {
  const code = errorCode(error);
  if (code) {
    return AUTH_MESSAGES[code] ?? "Não foi possível autenticar. Tente novamente.";
  }
  return error instanceof Error ? error.message : "Erro inesperado.";
}
