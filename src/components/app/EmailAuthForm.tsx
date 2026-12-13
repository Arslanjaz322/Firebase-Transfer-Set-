import { useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as fbSignOut,
  updateProfile,
} from "firebase/auth";

import { firebaseAuth } from "@/lib/firebase";

type Mode = "signin" | "signup" | "forgot";

const FIELD = "h-12 rounded-full bg-card px-5";

function friendly(e: unknown) {
  const code = typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "";
  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/invalid-login-credentials":
      return "Email or password is incorrect.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Sign in instead.";
    case "auth/weak-password":
      return "Use at least 8 characters for your password.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "Couldn't reach the sign-in service. Check your internet connection.";
    case "auth/operation-not-allowed":
      return "Email sign-in isn't switched on yet. Enable Email/Password in Firebase → Authentication → Sign-in method.";
    case "auth/unauthorized-continue-uri":
    case "auth/unauthorized-domain":
      return "This website address isn't allowed yet. Add it in Firebase → Authentication → Settings → Authorized domains.";
    default:
      return e instanceof Error ? e.message : "Something went wrong. Please try again.";
  }
}

/** Email + password sign-in, sign-up and password reset. Successful sign-in is picked up by the auth page. */
export function EmailAuthForm() {
  const [mode, setMode] = useState<Mode>("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<null | "confirm" | "reset">(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [resending, setResending] = useState(false);

  const verifyOptions = () => ({ url: `${window.location.origin}/auth` });

  /** Sends the confirmation email again (signs in briefly with the typed email and password to do so). */
  async function resendConfirmation() {
    const mail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(mail) || !password) {
      toast.error("Enter your email and password above, then try again.");
      return;
    }
    setResending(true);
    try {
      const auth = firebaseAuth();
      const cred = await signInWithEmailAndPassword(auth, mail, password);
      if (cred.user.emailVerified) {
        toast.success("Your email is already confirmed.");
        return; // the auth page continues on its own
      }
      await sendEmailVerification(cred.user, verifyOptions());
      await fbSignOut(auth);
      setSent("confirm");
    } catch (e) {
      toast.error(friendly(e));
    } finally {
      setResending(false);
    }
  }

  async function submit() {
    const mail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(mail)) {
      toast.error("Please enter a valid email address.");
      return;
    }
    if (mode !== "forgot" && !password) {
      toast.error("Please enter your password.");
      return;
    }
    if (mode === "signup" && password.length < 8) {
      toast.error("Use at least 8 characters for your password.");
      return;
    }
    setBusy(true);
    try {
      const auth = firebaseAuth();
      if (mode === "signin") {
        const cred = await signInWithEmailAndPassword(auth, mail, password);
        if (!cred.user.emailVerified) {
          try {
            await sendEmailVerification(cred.user, verifyOptions());
          } catch {
            /* a recent email was already sent */
          }
          await fbSignOut(auth);
          setSent("confirm");
        }
        // Otherwise a session now exists; the auth page redirects automatically.
      } else if (mode === "signup") {
        const cred = await createUserWithEmailAndPassword(auth, mail, password);
        if (name.trim()) await updateProfile(cred.user, { displayName: name.trim() });
        await sendEmailVerification(cred.user, verifyOptions());
        await fbSignOut(auth);
        setSent("confirm");
      } else {
        await sendPasswordResetEmail(auth, mail, verifyOptions());
        setSent("reset");
      }
    } catch (e) {
      const code = typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : "";
      setUnconfirmed(false);
      if (mode === "forgot" && code === "auth/user-not-found") {
        setSent("reset"); // don't reveal which emails have accounts
      } else {
        toast.error(friendly(e));
      }
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-3xl border border-border bg-card p-6 text-center shadow-card">
        <MailCheck className="mx-auto size-7 text-brand" />
        <h2 className="mt-3 font-semibold">Check your email</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {sent === "confirm"
            ? <>We sent a confirmation link to <span className="font-medium text-foreground">{email.trim()}</span>. Open it to finish creating your account.</>
            : <>If an account exists for <span className="font-medium text-foreground">{email.trim()}</span>, we sent a link to set a new password.</>}
        </p>
        {sent === "confirm" && (
          <Button type="button" variant="link" className="mt-1" disabled={resending} onClick={() => void resendConfirmation()}>
            {resending && <Loader2 className="animate-spin" />} Didn't get it? Send again
          </Button>
        )}
        <Button type="button" variant="link" className="mt-1" onClick={() => { setSent(null); setUnconfirmed(false); setMode("signin"); }}>
          Back to sign in
        </Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-3"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {mode === "signup" && (
        <Input className={FIELD} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" aria-label="Your name" maxLength={80} />
      )}
      <Input className={FIELD} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" autoComplete="email" aria-label="Email address" />
      {mode !== "forgot" && (
        <Input
          className={FIELD}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={mode === "signup" ? "Create a password (8+ characters)" : "Password"}
          autoComplete={mode === "signup" ? "new-password" : "current-password"}
          aria-label="Password"
        />
      )}
      <Button type="submit" variant="ink" size="xl" className="w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />}
        {mode === "signin" ? "Sign in with email" : mode === "signup" ? "Create account" : "Send reset link"}
      </Button>
      {unconfirmed && (
        <button type="button" className="w-full px-2 text-center text-sm font-semibold hover:underline" disabled={resending} onClick={() => void resendConfirmation()}>
          {resending ? "Sending…" : "Resend confirmation email"}
        </button>
      )}
      <div className="flex items-center justify-between px-2 text-sm">
        {mode === "signin" ? (
          <>
            <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setMode("forgot")}>Forgot password?</button>
            <button type="button" className="font-semibold hover:underline" onClick={() => setMode("signup")}>Create account</button>
          </>
        ) : (
          <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setMode("signin")}>
            {mode === "signup" ? "Already have an account? " : ""}<span className="font-semibold text-foreground">Sign in</span>
          </button>
        )}
      </div>
    </form>
  );
}
