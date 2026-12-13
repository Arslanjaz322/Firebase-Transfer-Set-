import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Link2, Loader2, Mail, Send, Share2, ShieldOff } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { disableSharing, enableSharing, getShareState, shareUrl, shareWithEmail, type ShareState, type SharePlatform } from "@/lib/drive";

const PLATFORMS: { id: SharePlatform; label: string; color: string }[] = [
  { id: "whatsapp", label: "WhatsApp", color: "#25D366" },
  { id: "telegram", label: "Telegram", color: "#229ED9" },
  { id: "facebook", label: "Facebook", color: "#1877F2" },
  { id: "x", label: "X", color: "#111111" },
  { id: "linkedin", label: "LinkedIn", color: "#0A66C2" },
  { id: "email", label: "Email", color: "#6b7280" },
];

type Target = { id: string; title: string; kind: "record" | "file" };

export function ShareDialog({ target, onClose, onError }: { target: Target | null; onClose: () => void; onError: (e: unknown, fb: string) => void }) {
  const [state, setState] = useState<ShareState | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState("");

  useEffect(() => {
    setState(null);
    setCopied(false);
    setEmail("");
    if (!target) return;
    let live = true;
    getShareState(target.id)
      .then((s) => live && setState(s))
      .catch((e) => {
        onError(e, "Couldn't read sharing settings.");
        onClose();
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id]);

  const run = useCallback(
    async (fn: () => Promise<ShareState>, fb: string) => {
      setBusy(true);
      try {
        setState(await fn());
      } catch (e) {
        onError(e, fb);
      } finally {
        setBusy(false);
      }
    },
    [onError],
  );

  const link = state?.link;
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Share2 className="size-5" /> Share {target?.kind === "record" ? "record" : "file"}
          </DialogTitle>
          <DialogDescription className="truncate">{target?.title}</DialogDescription>
        </DialogHeader>

        {!state ? (
          <div className="grid place-items-center py-10">
            <Loader2 className="animate-spin text-muted-foreground" />
          </div>
        ) : !state.shared ? (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              This is private. Create a link so anyone you send it to can view {target?.kind === "record" ? "the record and its files" : "this file"} in Google Drive. You can switch it off again at any time.
            </p>
            <Button variant="ink" className="w-full" disabled={busy} onClick={() => target && run(() => enableSharing(target.id), "Couldn't create the link.")}>
              {busy ? <Loader2 className="animate-spin" /> : <Link2 />} Create share link
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="flex gap-2">
              <Input readOnly value={link ?? ""} onFocus={(e) => e.currentTarget.select()} aria-label="Share link" className="h-10" />
              <Button
                variant="pill"
                className="shrink-0 px-4"
                onClick={async () => {
                  if (!link) return;
                  try {
                    await navigator.clipboard.writeText(link);
                    setCopied(true);
                    toast.success("Link copied");
                    setTimeout(() => setCopied(false), 2000);
                  } catch {
                    toast.error("Couldn't copy. Select the link and copy it manually.");
                  }
                }}
              >
                {copied ? <Check /> : <Copy />} Copy
              </Button>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Send via</p>
              <div className="grid grid-cols-3 gap-2">
                {PLATFORMS.map((p) => (
                  <a
                    key={p.id}
                    href={link ? shareUrl(p.id, link, target?.title ?? "") : "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 py-2.5 text-sm font-medium transition-colors hover:bg-secondary"
                  >
                    <span className="size-2.5 rounded-full" style={{ background: p.color }} aria-hidden />
                    {p.label}
                  </a>
                ))}
              </div>
              {canNativeShare && (
                <Button
                  variant="pill"
                  className="mt-2 w-full"
                  onClick={() => link && navigator.share({ title: target?.title ?? "", url: link }).catch(() => undefined)}
                >
                  <Send /> More apps…
                </Button>
              )}
            </div>

            <form
              className="flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!target || !email.trim()) return;
                setBusy(true);
                try {
                  await shareWithEmail(target.id, email);
                  toast.success(`Invitation sent to ${email.trim()}`);
                  setEmail("");
                } catch (er) {
                  onError(er, "Couldn't share with that email.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Invite by Google email" className="h-10" aria-label="Email address" />
              <Button type="submit" variant="pill" className="shrink-0 px-4" disabled={busy}>
                <Mail /> Invite
              </Button>
            </form>

            <Button variant="ghost" className="w-full text-destructive hover:text-destructive" disabled={busy} onClick={() => target && run(() => disableSharing(target.id), "Couldn't stop sharing.")}>
              <ShieldOff /> Stop sharing (make private)
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
