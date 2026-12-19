import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, ImagePlus, Loader2, Lock, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { createPayment, errorMessage, FREE_FILE_SAVES, getPayQr, MAX_FILES, shrinkImage, untilLabel, type Plan, type SaveKind } from "@/lib/files";

const COPY: Record<SaveKind, { title: string; used: string; unlocked: string }> = {
  fields: {
    title: "Unlock unlimited field saves (monthly)",
    used: `You have used your ${MAX_FILES} free field saves.`,
    unlocked: "unlimited field saves",
  },
  files: {
    title: "Unlock unlimited file saves (monthly)",
    used: `You have used your ${FREE_FILE_SAVES} free file save.`,
    unlocked: "unlimited file saves",
  },
};

/**
 * Shown when someone has used the free saves of one option. Paying is connected for the File save option in
 * Pakistan; everything else shows a short "not available yet" message.
 */
export function PaywallDialog({ kind, plan, onClose }: { kind: SaveKind | null; plan: Plan | undefined; onClose: () => void }) {
  const qc = useQueryClient();
  const [method, setMethod] = useState("");
  const [txn, setTxn] = useState("");
  const [sender, setSender] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [proof, setProof] = useState<{ name: string; data: string } | null>(null);
  const [reading, setReading] = useState(false);
  const [qr, setQr] = useState<string | null>(null);

  const kp = kind && plan ? plan[kind] : null;
  const info = plan?.payInfo ?? null;

  useEffect(() => {
    if (kind) {
      setTxn("");
      setSender("");
      setSent(false);
      setProof(null);
    }
  }, [kind]);
  useEffect(() => {
    if (info?.methods.length && !info.methods.some((m) => m.id === method)) setMethod(info.methods[0]!.id);
  }, [info, method]);

  const chosenHasQr = !!info?.methods.find((m) => m.id === method)?.qr;
  useEffect(() => {
    setQr(null);
    if (!kind || !chosenHasQr) return;
    let live = true;
    getPayQr(method)
      .then((d) => live && setQr(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [kind, method, chosenHasQr]);

  if (!kind) return null;
  const copy = COPY[kind];
  const title = kp?.unlimited ? copy.title.replace("Unlock", "Renew") : kp?.expired ? copy.title.replace("Unlock", "Renew") : copy.title;
  const used = kp?.unlimited
    ? `Your monthly plan is active until ${untilLabel(kp.expiresAt)}. Paying now adds 30 more days.`
    : kp?.expired
      ? `Your monthly plan ended on ${untilLabel(kp.expiresAt)}. Renew to keep saving without limits - everything you saved stays safe.`
      : copy.used;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!kind) return;
    setBusy(true);
    try {
      await createPayment({ kind, method, txn_ref: txn, sender, ...(proof ? { proof: proof.data } : {}) });
      setSent(true);
      void qc.invalidateQueries({ queryKey: ["plan"] });
    } catch (er) {
      toast.error(errorMessage(er, "Couldn't send the payment details. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  async function pickProof(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setReading(true);
    try {
      setProof({ name: f.name, data: await shrinkImage(f) });
    } catch (er) {
      toast.error(errorMessage(er, "Couldn't read that picture. Try another screenshot."));
    } finally {
      setReading(false);
    }
  }

  let body: React.ReactNode;
  if (sent || kp?.pending) {
    body = (
      <div className="flex gap-3 rounded-2xl border border-border bg-secondary/50 p-4 text-sm">
        {sent ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brand" /> : <Clock className="mt-0.5 size-5 shrink-0 text-warning" />}
        <p>
          {sent ? "Thank you! Your payment details were sent." : "Your payment is waiting for review."} As soon as it is confirmed, {copy.unlocked} are
          switched on (or extended by 30 days) for your account. You can keep working in the meantime.
        </p>
      </div>
    );
  } else if (!kp?.canPay || !info) {
    body = (
      <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
        {kind === "files" && plan?.country
          ? "Payments for this option aren't available in your country yet."
          : "Payments for this option are coming soon. Your free saves stay available, and anything you have saved stays safe."}
      </p>
    );
  } else if (!info.methods.length) {
    body = (
      <p className="rounded-2xl border border-dashed border-border p-4 text-sm text-muted-foreground">
        Payment details haven't been set up yet. Please contact the website owner to unlock {copy.unlocked}.
      </p>
    );
  } else {
    const chosen = info.methods.find((m) => m.id === method) ?? info.methods[0]!;
    body = (
      <form onSubmit={submit} className="space-y-4">
        {kp.price && (
          <div className="flex items-baseline justify-between rounded-2xl bg-secondary/60 px-4 py-3">
            <span className="text-sm text-muted-foreground">{kp.unlimited ? "Renew for another month" : kp.expired ? "Renew for 1 month" : "Per month (30 days)"}</span>
            <span className="text-xl font-semibold">
              {kp.price.currency} {kp.price.amount.toLocaleString()}
            </span>
          </div>
        )}
        <div className="grid gap-2" role="radiogroup" aria-label="Payment method">
          {info.methods.map((m) => (
            <button
              type="button"
              key={m.id}
              role="radio"
              aria-checked={m.id === chosen.id}
              onClick={() => setMethod(m.id)}
              className={
                "rounded-2xl border px-4 py-2.5 text-left text-sm transition-colors " +
                (m.id === chosen.id ? "border-brand bg-brand/5 ring-2 ring-brand/20" : "border-border hover:bg-secondary/50")
              }
            >
              <span className="font-semibold">{m.label}</span>
              <span className="block whitespace-pre-line text-muted-foreground">
                {m.account}
                {info.accountName ? ` · ${info.accountName}` : ""}
              </span>
            </button>
          ))}
        </div>
        {qr && (
          <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-border p-3">
            <img src={qr} alt={`${chosen.label} QR code`} className="size-48 rounded-lg bg-white object-contain" />
            <span className="text-xs text-muted-foreground">Scan with your {chosen.label} app to pay {kp.price ? `${kp.price.currency} ${kp.price.amount.toLocaleString()}` : ""}</span>
          </div>
        )}
        {info.note && <p className="text-xs text-muted-foreground">{info.note}</p>}
        <p className="text-sm text-muted-foreground">
          Send the amount to the account above, then enter the transaction ID from the confirmation message <b>or</b> attach a screenshot of the payment.
        </p>
        <Input value={txn} onChange={(e) => setTxn(e.target.value)} placeholder="Transaction ID" className="h-11" maxLength={64} aria-label="Transaction ID" />
        <div className="text-center text-xs text-muted-foreground">- or -</div>
        {proof ? (
          <div className="flex items-center gap-3 rounded-2xl border border-border p-2">
            <img src={proof.data} alt="Payment screenshot" className="size-14 rounded-xl object-cover" />
            <span className="min-w-0 flex-1 truncate text-sm">{proof.name}</span>
            <Button type="button" variant="ghost" size="icon" aria-label="Remove screenshot" onClick={() => setProof(null)}>
              <X />
            </Button>
          </div>
        ) : (
          <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-border text-sm text-muted-foreground hover:bg-secondary/50">
            {reading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />} Attach payment screenshot (JPG / PNG)
            <input type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void pickProof(e)} />
          </label>
        )}
        <Input value={sender} onChange={(e) => setSender(e.target.value)} placeholder="Your number / account (optional)" className="h-11" maxLength={40} aria-label="Your number or account" />
        <DialogFooter>
          <Button type="button" variant="pill" onClick={onClose}>Not now</Button>
          <Button type="submit" variant="ink" className="px-5" disabled={busy || reading || (txn.trim().length < 4 && !proof)}>
            {busy && <Loader2 className="animate-spin" />} I have paid
          </Button>
        </DialogFooter>
      </form>
    );
  }

  const showClose = sent || kp?.pending || !kp?.canPay || !info || !info.methods.length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Lock className="size-4 text-brand" /> {title}
          </DialogTitle>
          <DialogDescription>{used}</DialogDescription>
        </DialogHeader>
        {body}
        {showClose && (
          <DialogFooter>
            <Button type="button" variant="pill" onClick={onClose}>Close</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
