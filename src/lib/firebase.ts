import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth, type User } from "firebase/auth";

/** Firebase web config. Set these as BUILD variables (VITE_*) on Cloudflare; see FIREBASE-CLOUDFLARE-GUIDE.md. */
const config = {
  apiKey: import.meta.env["VITE_FIREBASE_API_KEY"] as string | undefined,
  authDomain: (import.meta.env["VITE_FIREBASE_AUTH_DOMAIN"] as string | undefined) || undefined,
  projectId: import.meta.env["VITE_FIREBASE_PROJECT_ID"] as string | undefined,
  appId: import.meta.env["VITE_FIREBASE_APP_ID"] as string | undefined,
};

export const firebaseConfigured = !!(config.apiKey && config.projectId && config.appId);

let app: FirebaseApp | undefined;

export function firebaseAuth(): Auth {
  if (typeof window === "undefined") throw new Error("Sign-in only works in the browser.");
  if (!firebaseConfigured) {
    throw new Error("Firebase isn't set up yet. Add the VITE_FIREBASE_* variables (see FIREBASE-CLOUDFLARE-GUIDE.md).");
  }
  app ??= getApps().length ? getApp() : initializeApp({
        apiKey: config.apiKey!,
        projectId: config.projectId!,
        appId: config.appId!,
        authDomain: config.authDomain || `${config.projectId}.firebaseapp.com`,
      });
  return getAuth(app);
}

/** Resolves with the signed-in user (or null) once Firebase has restored the saved session. */
export async function currentUser(): Promise<User | null> {
  if (!firebaseConfigured) return null;
  const auth = firebaseAuth();
  await auth.authStateReady();
  return auth.currentUser;
}
