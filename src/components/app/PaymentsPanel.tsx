import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminPaymentProof, adminPayments, adminQrList, adminReviewPayment, adminSetQr, type AdminPayment } from "@/lib/admin.functions";
import { shrinkImage } from "@/lib/files";
import { ago } from "@/lib/format";

const KIND_LABEL = { fields: "Field save", files: "File save" } as const;
const METHOD_LABEL: Record<string, string> = { easypaisa: "Easypaisa", jazzcash: "JazzCash", bank: "Bank transfer" };

/** The owner's own QR image for each payment method. Customers see it when they choose that method. */
function QrSettings() {
  const list = useServerFn(adminQrList);
  const save = useServerFn(adminSetQr);
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["admin-qr"], queryFn: () => list() });
  const [busy, setBusy] = useState<string | null>(null);

  async function put(method: "easypaisa" | "jazzcash" | "bank", file: File | undefined) {
    if (!file) return;
    setBusy(method);
    try {
      // PNG keeps the QR sharp so phones can scan it.
      const image = await shrinkImage(file, 700, 1, "png");
      if (image.length > 580_000) throw new Error("That picture is too large. Crop the QR code and try again.");
      await save({ data: { method, image } });
      await qc.invalidateQueries({ queryKey: ["admin-qr"] });
      toast.success("QR code saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save the QR code.");
    } finally {
      setBusy(null);
    }
  }
  async function remove(method: "easypaisa" | "jazzcash" | "bank") {
    setBusy(method);
    try {
      await save({ data: { method, image: null } });
      await qc.invalidateQueries({ queryKey: ["admin-qr"] });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mb-6 rounded-3xl border border-border bg-card p-4 shadow-card sm:p-6">
      <h3 className="text-sm font-semibold">Payment QR codes</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Upload the QR image from your Easypaisa / JazzCash app or bank. Customers see it under the method they choose, so they can scan and pay.
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        {(["easypaisa", "jazzcash", "bank"] as const).map((m) => (
          <div key={m} className="rounded-2xl border border-border p-3 text-center">
            <div className="mb-2 text-sm font-medium">{METHOD_LABEL[m]}</div>
            {data?.[m] ? <img src={data[m]} alt={`${METHOD_LABEL[m]} QR`} className="mx-auto mb-2 size-36 rounded-xl border border-border object-contain" /> : <div className="mx-auto mb-2 grid size-36 place-items-center rounded-xl border border-dashed border-border text-xs text-muted-foreground">No QR yet</div>}
            <div className="flex justify-center gap-2">
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 text-xs hover:bg-secondary/50">
                {busy === m ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />} {data?.[m] ? "Replace" : "Upload"}
                <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { void put(m, e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {data?.[m] && (
                <button type="button" className="h-8 rounded-full px-3 text-xs text-destructive hover:bg-destructive/10" disabled={busy === m} onClick={() => void remove(m)}>
                  Remove
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Owner panel: payment requests people sent. Approving one unlocks unlimited saves for that option. */
export function PaymentsPanel() {
  return (
    <>
      <QrSettings />
      <PaymentRequests />
    </>
  );
}

function PaymentRequests() {
  const list = useServerFn(adminPayments);
  const review = useServerFn(adminReviewPayment);
  const loadProof = useServerFn(adminPaymentProof);
  const [proofs, setProofs] = useState<Record<string, string | null>>({});
  const [shown, setShown] = useState<string | null>(null);

  async function toggleProof(id: string) {
    if (shown === id) return setShown(null);
    setShown(id);
    if (proofs[id] === undefined) {
      try {
        const d = await loadProof({ data: { id } });
        setProofs((m) => ({ ...m, [id]: d }));
      } catch {
        toast.error("Couldn't load the screenshot.");
        setShown(null);
      }
    }
  }
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-payments"], queryFn: () => list() });
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function decide(p: AdminPayment, decision: "approve" | "reject") {
    setBusy(p.id);
    try {
      const res = await review({ data: { id: p.id, decision, note: notes[p.id] } });
      if (!res.ok) toast.error(res.error);
      else toast.success(decision === "approve" ? "Approved — unlimited saves active for 30 days" : "Payment rejected");
      await qc.invalidateQueries({ queryKey: ["admin-payments"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update the payment.");
    } finally {
      setBusy(null);
    }
  }

  if (isLoading) return <Loader2 className="size-5 animate-spin text-brand" />;
  if (error || !data) return <p className="text-sm text-destructive">Couldn't load payments.</p>;
  if (!data.length) return <p className="rounded-3xl border border-dashed border-border px-6 py-10 text-sm text-muted-foreground">No payment requests yet.</p>;

  return (
    <ul className="divide-y divide-border overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      {data.map((p) => (
        <li key={p.id} className="grid gap-3 px-4 py-4 sm:px-6 md:grid-cols-[1fr_auto] md:items-center">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-sm font-semibold">{p.who}</span>
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs">{KIND_LABEL[p.kind]}</span>
              <span
                className={
                  "rounded-full px-2 py-0.5 text-xs font-medium " +
                  (p.status === "pending" ? "bg-warning/15 text-warning" : p.status === "approved" ? "bg-brand/15 text-brand" : "bg-destructive/10 text-destructive")
                }
              >
                {p.status}
              </span>
            </div>
            <div className="text-xs text-muted-foreground">
              {p.currency} {p.amount.toLocaleString()} · {METHOD_LABEL[p.method] ?? p.method} · {p.txn_ref.startsWith("SHOT-") ? <span className="text-foreground">screenshot only</span> : <>ID <span className="font-mono text-foreground">{p.txn_ref}</span></>}
              {p.sender ? <> · from {p.sender}</> : null}
              {p.country ? <> · {p.country}</> : null} · {ago(p.created_at)}
            </div>
            {p.has_proof ? (
              <div>
                <button type="button" className="text-xs font-medium text-brand underline" onClick={() => void toggleProof(p.id)}>
                  {shown === p.id ? "Hide screenshot" : "View screenshot"}
                </button>
                {shown === p.id && (
                  <div className="mt-2">
                    {proofs[p.id] ? (
                      <a href={proofs[p.id] ?? undefined} target="_blank" rel="noreferrer">
                        <img src={proofs[p.id] ?? undefined} alt="Payment screenshot" className="max-h-80 rounded-xl border border-border" />
                      </a>
                    ) : (
                      <Loader2 className="size-4 animate-spin" />
                    )}
                  </div>
                )}
              </div>
            ) : null}
            {p.status !== "pending" && p.note && <div className="text-xs text-muted-foreground">Note: {p.note}</div>}
          </div>
          {p.status === "pending" && (
            <div className="flex flex-wrap items-center gap-2">
              <Input
                className="h-9 w-44 rounded-full"
                placeholder="Note (optional)"
                value={notes[p.id] ?? ""}
                maxLength={300}
                onChange={(e) => setNotes((n) => ({ ...n, [p.id]: e.target.value }))}
                aria-label="Note"
              />
              <Button variant="ink" className="h-9 px-4" disabled={busy === p.id} onClick={() => void decide(p, "approve")}>
                {busy === p.id ? <Loader2 className="animate-spin" /> : <Check />} Approve
              </Button>
              <Button variant="pill" className="h-9 px-4" disabled={busy === p.id} onClick={() => void decide(p, "reject")}>
                <X /> Reject
              </Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
