import "server-only";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  applicationDefault,
  cert,
  getApps,
  initializeApp,
  type App,
  type ServiceAccount,
} from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

function serviceAccountFromEnvironment(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON inválida.");
  }
  return parsed as ServiceAccount;
}

function adminApp(): App {
  const existing = getApps()[0];
  if (existing) return existing;

  const serviceAccount = serviceAccountFromEnvironment();
  const gcloudConfigDir =
    process.env.CLOUDSDK_CONFIG ??
    (process.env.APPDATA
      ? join(process.env.APPDATA, "gcloud")
      : join(homedir(), ".config", "gcloud"));
  const localAdcFile = join(gcloudConfigDir, "application_default_credentials.json");
  const hasApplicationCredentials = Boolean(
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
      process.env.K_SERVICE ||
      process.env.FUNCTION_TARGET ||
      process.env.GAE_ENV ||
      process.env.FIRESTORE_EMULATOR_HOST ||
      existsSync(localAdcFile),
  );
  if (!serviceAccount && !hasApplicationCredentials) {
    const error = new Error(
      "Configure FIREBASE_SERVICE_ACCOUNT_JSON ou GOOGLE_APPLICATION_CREDENTIALS no servidor.",
    );
    Object.assign(error, { code: "app/invalid-credential" });
    throw error;
  }

  const credential = serviceAccount
    ? cert(serviceAccount)
    : applicationDefault();
  const projectId =
    process.env.FIREBASE_PROJECT_ID ?? process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  const storageBucket =
    process.env.FIREBASE_STORAGE_BUCKET ??
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;

  return initializeApp({
    credential,
    ...(projectId ? { projectId } : {}),
    ...(storageBucket ? { storageBucket } : {}),
  });
}

export function getFirebaseAdminAuth() {
  return getAuth(adminApp());
}

export function getFirebaseAdminFirestore() {
  return getFirestore(adminApp());
}

export function getFirebaseAdminBucket() {
  const app = adminApp();
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ??
    process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  return bucketName ? getStorage(app).bucket(bucketName) : null;
}
