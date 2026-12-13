import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Cloud, CloudOff, FolderOpen, Loader2, LogOut, Plus, Search } from "lucide-react";

import { AppShell, PageHeading } from "@/components/app/AppShell";
import { RecordDetailDialog, RecordFormDialog, type ShareTarget } from "@/components/app/RecordDialogs";
import { ShareDialog } from "@/components/app/ShareDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/lib/auth";
import { listRecords, type DriveRecord } from "@/lib/drive";
import { longDate } from "@/lib/format";
import { useDrive } from "@/lib/use-drive";

export const Route = createFileRoute("/_authenticated/records")({
  head: () => ({
    meta: [
      { title: "Records — Transfer Set" },
      { name: "description", content: "Save records with images and PDFs to your own Google Drive, then download or share them." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RecordsPage,
});

function RecordsPage() {
  const { user } = useAuth();
  const drive = useDrive(user?.email ?? undefined);
  const [q, setQ] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<DriveRecord | null>(null);
  const [open, setOpen] = useState<DriveRecord | null>(null);
  const [share, setShare] = useState<ShareTarget | null>(null);

  const list = useQuery({ queryKey: ["drive-records"], queryFn: listRecords, enabled: drive.connected, retry: false });
  const records = list.data ?? [];

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? records.filter((r) => r.name.toLowerCase().includes(s) || r.notes.toLowerCase().includes(s) || r.date.includes(s)) : records;
  }, [records, q]);

  // If listing fails (e.g. expired token) fall back to the "connect" screen.
  const { handleError, connected } = drive;
  useEffect(() => {
    if (list.error && connected) handleError(list.error, "Couldn't load your records.");
  }, [list.error, connected, handleError]);

  return (
    <AppShell>
      <PageHeading eyebrow={drive.connected ? `${records.length} saved in your Google Drive` : "Google Drive"} title="Records">
        {drive.connected && (
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search records" className="h-11 rounded-full bg-card pl-10" aria-label="Search records" />
            </div>
            <Button variant="ink" className="h-11 px-5" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus /> Save record
            </Button>
          </div>
        )}
      </PageHeading>

      {!drive.ready ? null : !drive.configured ? (
        <Notice icon={<CloudOff className="size-6" />} title="Google Drive isn't set up yet">
          Add your Google client ID as <code className="rounded bg-secondary px-1.5 py-0.5">VITE_GOOGLE_CLIENT_ID</code> and rebuild. The steps are in <code className="rounded bg-secondary px-1.5 py-0.5">GOOGLE-DRIVE-SETUP.md</code>.
        </Notice>
      ) : !drive.connected ? (
        <Notice icon={<Cloud className="size-6" />} title="Connect your Google Drive">
          Records, images and PDFs are stored only in your own Drive, in a folder called “Transfer Set Records”. We can only see files this app creates, never the rest of your Drive.
          <Button variant="ink" className="mt-5 px-6" disabled={drive.busy} onClick={() => drive.connect()}>
            {drive.busy && <Loader2 className="animate-spin" />} {drive.returning ? "Reconnect Google Drive" : "Connect Google Drive"}
          </Button>
        </Notice>
      ) : list.isLoading ? (
        <div className="grid place-items-center py-24"><Loader2 className="animate-spin text-muted-foreground" /></div>
      ) : !records.length ? (
        <Notice icon={<FolderOpen className="size-6" />} title="No records yet">
          Save your first record with a name, a date and any images or PDFs.
          <Button variant="ink" className="mt-5 px-6" onClick={() => { setEditing(null); setFormOpen(true); }}><Plus /> Save record</Button>
        </Notice>
      ) : !shown.length ? (
        <p className="py-16 text-center text-sm text-muted-foreground">No records match “{q}”.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((r) => (
            <li key={r.id}>
              <button onClick={() => setOpen(r)} className="group flex h-full w-full flex-col rounded-3xl border border-border bg-card p-5 text-left shadow-card transition-transform hover:-translate-y-0.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"><CalendarDays className="size-3.5" /> {longDate(r.date)}</span>
                <span className="mt-2 line-clamp-2 text-lg font-semibold group-hover:underline">{r.name}</span>
                {r.notes && <span className="mt-1 line-clamp-2 text-sm text-muted-foreground">{r.notes}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}

      {drive.connected && (
        <div className="mt-10 flex justify-center">
          <Button variant="ghost" className="text-muted-foreground" onClick={() => drive.disconnect()}>
            <LogOut /> Disconnect Google Drive
          </Button>
        </div>
      )}

      <RecordFormDialog
        open={formOpen}
        record={editing}
        onClose={() => setFormOpen(false)}
        onError={drive.handleError}
        onSaved={(saved) => setOpen((cur) => (cur && cur.id === saved.id ? saved : cur))}
      />
      <RecordDetailDialog
        record={open ? (records.find((r) => r.id === open.id) ?? open) : null}
        onClose={() => setOpen(null)}
        onEdit={(r) => { setEditing(r); setFormOpen(true); }}
        onShare={setShare}
        onError={drive.handleError}
      />
      <ShareDialog target={share} onClose={() => setShare(null)} onError={drive.handleError} />
    </AppShell>
  );
}

function Notice({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center rounded-3xl border border-dashed border-border bg-card px-6 py-14 text-center shadow-card">
      <span className="grid size-12 place-items-center rounded-full bg-secondary text-muted-foreground">{icon}</span>
      <h2 className="mt-4 text-xl font-semibold">{title}</h2>
      <div className="mt-2 flex flex-col items-center text-sm text-muted-foreground">{children}</div>
    </div>
  );
}
