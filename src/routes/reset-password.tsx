import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { BrandMark } from "@/components/app/BrandMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmPasswordReset, verifyPasswordResetCode } from "firebase/auth";

import { firebaseAuth } from "@/lib/firebase";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (s: Record<string, unknown>): { oobCode?: string } => ({
    ...(typeof s["oobCode"] === "string" && s["oobCode"] ? { oobCode: s["oobCode"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Set a new password — Transfer Set" },
      { name: "description", content: "Choose a new password for your Transfer Set account." },
      { property: "og:title", content: "Set a new password — Transfer Set" },
      { property: "og:description", content: "Choose a new password for your Transfer Set account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { oobCode } = Route.useSearch();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [state, setState] = useState<"checking" | "ready" | "invalid">("checking");

  // Firebase's reset link carries a one-time code; make sure it is still valid.
  useEffect(() => {
    if (!oobCode) {
      setState("invalid");
      return;
    }
    let active = true;
    verifyPasswordResetCode(firebaseAuth(), oobCode)
      .then((mail) => {
        if (!active) return;
        setEmail(mail);
        setState("ready");
      })
      .catch(() => active && setState("invalid"));
    return () => {
      active = false;
    };
  }, [oobCode]);

  async function submit() {
    if (!oobCode) return;
    if (password.length < 8) {
      toast.error("Use at least 8 characters for your password.");
      return;
    }
    setBusy(true);
    try {
      await confirmPasswordReset(firebaseAuth(), oobCode, password);
      toast.success("Password updated. You can sign in now.");
      navigate({ to: "/auth", replace: true });
    } catch {
      toast.error("This link has expired or was already used. Request a new one.");
      setState("invalid");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-dvh items-center justify-center bg-background px-5">
      <div className="w-full max-w-[350px] animate-rise">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark compact />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight">Set a new password</h1>
          {email && <p className="mt-2 text-sm text-muted-foreground">{email}</p>}
        </div>
        {state === "ready" ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Input className="h-12 rounded-full bg-card px-5" type="password" autoComplete="new-password" placeholder="New password (8+ characters)" aria-label="New password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <Button type="submit" variant="ink" size="xl" className="w-full" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Save new password
            </Button>
          </form>
        ) : state === "checking" ? (
          <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Checking your link…</p>
        ) : (
          <div className="text-center text-sm text-muted-foreground">
            This link has expired or was already used.
            <Button asChild variant="pill" className="mt-4 w-full"><Link to="/auth">Back to sign in</Link></Button>
          </div>
        )}
      </div>
    </div>
  );
}
