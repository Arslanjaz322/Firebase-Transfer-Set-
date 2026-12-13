import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signOut as fbSignOut, type User as FirebaseUser } from "firebase/auth";
import type { QueryClient } from "@tanstack/react-query";

import { firebaseAuth, firebaseConfigured } from "@/lib/firebase";

/** The signed-in person, in the shape the rest of the app already uses. */
export type AppUser = {
  id: string;
  email: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  user_metadata: { full_name?: string | null; avatar_url?: string | null };
};

type AuthState = { session: { user: AppUser } | null; user: AppUser | null; loading: boolean };

const AuthContext = createContext<AuthState>({ session: null, user: null, loading: true });

/** Email/password accounts only count once the address is confirmed; Google accounts always do. */
export function isUsable(u: FirebaseUser | null): u is FirebaseUser {
  if (!u) return false;
  const viaPassword = u.providerData.length > 0 && u.providerData.every((p) => p.providerId === "password");
  return !viaPassword || u.emailVerified;
}

function toAppUser(u: FirebaseUser): AppUser {
  return {
    id: u.uid,
    email: u.email,
    created_at: u.metadata.creationTime ? new Date(u.metadata.creationTime).toISOString() : null,
    last_sign_in_at: u.metadata.lastSignInTime ? new Date(u.metadata.lastSignInTime).toISOString() : null,
    user_metadata: { full_name: u.displayName, avatar_url: u.photoURL },
  };
}

/** Single app-wide session listener. Firebase remembers the session and refreshes it automatically. */
export function AuthProvider({ children, queryClient }: { children: ReactNode; queryClient: QueryClient }) {
  const [state, setState] = useState<AuthState>({ session: null, user: null, loading: true });

  useEffect(() => {
    if (!firebaseConfigured) {
      setState({ session: null, user: null, loading: false });
      return;
    }
    let last: string | null = null;
    const off = onAuthStateChanged(firebaseAuth(), (u) => {
      const usable = isUsable(u) ? u : null;
      const user = usable ? toAppUser(usable) : null;
      setState({ session: user ? { user } : null, user, loading: false });
      const id = user?.id ?? null;
      if (id !== last) {
        if (last !== null || id === null) queryClient.clear();
        last = id;
      }
    });
    return off;
  }, [queryClient]);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function displayName(user: AppUser | null | undefined, profileName?: string | null) {
  if (profileName) return profileName;
  const meta = user?.user_metadata ?? {};
  return meta.full_name || user?.email?.split("@")[0] || "there";
}

export function avatarUrl(user: AppUser | null | undefined) {
  return user?.user_metadata?.avatar_url || "";
}

/** Only allow same-origin relative paths as post-login destinations. */
export function safeRedirect(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return undefined;
  if (value.startsWith("/auth") || value.startsWith("/admin")) return undefined;
  return value;
}

export async function signOut(queryClient: QueryClient) {
  await queryClient.cancelQueries();
  queryClient.clear();
  try {
    // The tool keeps an unsaved working copy in this browser; drop it so the next person starts clean.
    localStorage.removeItem("pdt_doc");
  } catch {
    /* storage unavailable */
  }
  if (firebaseConfigured) await fbSignOut(firebaseAuth());
}
