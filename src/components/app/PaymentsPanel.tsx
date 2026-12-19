import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminPayments, adminReviewPayment, type AdminPayment } from "@/lib/admin.functions";
import { ago } from "@/lib/format";

const KIND_LABEL = { fields: "Field save", files: "File save" } as const;
const METHOD_LABEL: Record<string, string> = { easypaisa: "Easypaisa", jazzcash: "JazzCash", bank: "Bank transfer" };

/** Owner panel: payment requests people sent. Approving one unlocks unlimited saves for that option. */
export function PaymentsPanel() {
  const list = useServerFn(adminPayments);
  const review = useServerFn(adminReviewPayment);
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
              {p.currency} {p.amount.toLocaleString()} · {METHOD_LABEL[p.method] ?? p.method} · ID <span className="font-mono text-foreground">{p.txn_ref}</span>
              {p.sender ? <> · from {p.sender}</> : null}
              {p.country ? <> · {p.country}</> : null} · {ago(p.created_at)}
            </div>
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
