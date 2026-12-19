import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, ListChecks, Lock, MoreHorizontal, PencilLine, Search, Trash2, ExternalLink } from "lucide-react";

import { AppShell, PageHeading } from "@/components/app/AppShell";
import { DeleteDialog, RenameDialog } from "@/components/app/FileActions";
import { PaywallDialog } from "@/components/app/PaywallDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useQuery } from "@tanstack/react-query";
import { fileSavesQuery, filledLabel, filesQuery, planQuery, untilLabel, type FileSaveSummary, type FileSummary, type SaveKind } from "@/lib/files";
import { ago, longDate } from "@/lib/format";
import { EmptyFiles } from "@/components/app/EmptyFiles";

export const Route = createFileRoute("/_authenticated/files")({
  head: () => ({
    meta: [
      { title: "My files — Transfer Set" },
      { name: "description", content: "Open, rename and delete your saved property documents." },
      { property: "og:title", content: "My files — Transfer Set" },
      { property: "og:description", content: "Open, rename and delete your saved property documents." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(filesQuery()), context.queryClient.ensureQueryData(fileSavesQuery())]),
  component: FilesPage,
});

function FilesPage() {
  const { data: files } = useSuspenseQuery(filesQuery());
  const { data: fileSaves } = useSuspenseQuery(fileSavesQuery());
  const { data: plan } = useQuery(planQuery());
  const [tab, setTab] = useState<SaveKind>("fields");
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<{ file: FileSummary | FileSaveSummary; kind: SaveKind } | null>(null);
  const [deleting, setDeleting] = useState<{ file: FileSummary | FileSaveSummary; kind: SaveKind } | null>(null);
  const [paywall, setPaywall] = useState<SaveKind | null>(null);

  const shownFields = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? files.filter((f) => f.name.toLowerCase().includes(s)) : files;
  }, [files, q]);
  const shownFiles = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? fileSaves.filter((f) => `${f.name} ${f.cat_names}`.toLowerCase().includes(s)) : fileSaves;
  }, [fileSaves, q]);

  const kp = plan?.[tab];
  const total = tab === "fields" ? files.length : fileSaves.length;
  const free = kp?.free ?? (tab === "fields" ? 10 : 1);
  const eyebrow = kp?.unlimited
    ? `${total} saved · unlimited until ${untilLabel(kp.expiresAt)}`
    : tab === "fields"
      ? `${total} of ${free} free field saves used`
      : `${total} of ${free} free file save used`;
  const atLimit = !!kp && !kp.unlimited && total >= free;
  const canRenew = !!kp && kp.canPay && (kp.unlimited || kp.expired);

  return (
    <AppShell>
      <PageHeading eyebrow={eyebrow} title="My files">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files" className="h-11 rounded-full bg-card pl-10" aria-label="Search files" />
        </div>
      </PageHeading>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full border border-border bg-card p-1" role="tablist" aria-label="Kind of save">
          {([
            ["fields", "Saved fields", ListChecks, files.length],
            ["files", "Saved files", FileText, fileSaves.length],
          ] as const).map(([k, label, Icon, n]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={"inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors " + (tab === k ? "bg-ink text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              <Icon className="size-4" /> {label} <span className="opacity-70">{n}</span>
            </button>
          ))}
        </div>
        {(atLimit || canRenew) && (
          <Button variant="pill" className="h-9 px-4" onClick={() => setPaywall(tab)}>
            <Lock /> {kp?.unlimited || kp?.expired ? "Renew monthly plan" : "Unlock unlimited"}
          </Button>
        )}
      </div>

      {tab === "fields" ? (
        !files.length ? (
          <EmptyFiles />
        ) : !shownFields.length ? (
          <p className="py-16 text-center text-sm text-muted-foreground">No files match “{q}”.</p>
        ) : (
          <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
            <div className="hidden grid-cols-[1fr_110px_150px_150px_56px] gap-4 border-b border-border px-6 py-3 text-xs font-medium text-muted-foreground md:grid">
              <span>Name</span><span>Details filled</span><span>Last edited</span><span>Created</span><span />
            </div>
            <ul className="divide-y divide-border">
              {shownFields.map((f) => (
                <li key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 sm:px-6 md:grid-cols-[1fr_110px_150px_150px_56px] md:gap-4">
                  <Link to="/tool" search={{ file: f.id }} className="group flex min-w-0 items-center gap-3">
                    <span className="grid h-11 w-9 shrink-0 place-items-center rounded-md border border-border bg-background ruled">
                      <FileText className="size-4 text-muted-foreground" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold group-hover:underline">{f.name}</span>
                      <span className="block text-xs text-muted-foreground md:hidden">
                        {filledLabel(f.filled_count)} · edited {ago(f.updated_at)}
                      </span>
                    </span>
                  </Link>
                  <span className="hidden text-sm text-muted-foreground md:block">{f.filled_count}</span>
                  <span className="hidden text-sm text-muted-foreground md:block" title={longDate(f.updated_at)}>{ago(f.updated_at)}</span>
                  <span className="hidden text-sm text-muted-foreground md:block">{longDate(f.created_at)}</span>
                  <RowMenu name={f.name} open={<Link to="/tool" search={{ file: f.id }}><ExternalLink /> Open & edit</Link>} onRename={() => setRenaming({ file: f, kind: "fields" })} onDelete={() => setDeleting({ file: f, kind: "fields" })} />
                </li>
              ))}
            </ul>
          </div>
        )
      ) : !fileSaves.length ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
          <span className="grid h-14 w-11 place-items-center rounded-md border border-border bg-background ruled">
            <FileText className="size-5 text-muted-foreground" />
          </span>
          <p className="mt-4 font-semibold">No saved files yet</p>
          <p className="mt-1 max-w-xs text-sm text-muted-foreground">Open the tool, choose a document category and press Save → Save file.</p>
          <Button asChild variant="ink" className="mt-5 px-5">
            <Link to="/tool" search={{ new: true }}>New document</Link>
          </Button>
        </div>
      ) : !shownFiles.length ? (
        <p className="py-16 text-center text-sm text-muted-foreground">No files match “{q}”.</p>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
          <div className="hidden grid-cols-[1fr_90px_150px_150px_56px] gap-4 border-b border-border px-6 py-3 text-xs font-medium text-muted-foreground md:grid">
            <span>Name</span><span>Pages</span><span>Last edited</span><span>Created</span><span />
          </div>
          <ul className="divide-y divide-border">
            {shownFiles.map((f) => (
              <li key={f.id} className="grid grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 sm:px-6 md:grid-cols-[1fr_90px_150px_150px_56px] md:gap-4">
                <Link to="/tool" search={{ filesave: f.id }} className="group flex min-w-0 items-center gap-3">
                  <span className="grid h-11 w-9 shrink-0 place-items-center rounded-md border border-border bg-background ruled">
                    <FileText className="size-4 text-muted-foreground" />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold group-hover:underline">{f.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {f.cat_names || "—"}
                      <span className="md:hidden"> · {f.page_count} page{f.page_count === 1 ? "" : "s"} · edited {ago(f.updated_at)}</span>
                    </span>
                  </span>
                </Link>
                <span className="hidden text-sm text-muted-foreground md:block">{f.page_count}</span>
                <span className="hidden text-sm text-muted-foreground md:block" title={longDate(f.updated_at)}>{ago(f.updated_at)}</span>
                <span className="hidden text-sm text-muted-foreground md:block">{longDate(f.created_at)}</span>
                <RowMenu name={f.name} open={<Link to="/tool" search={{ filesave: f.id }}><ExternalLink /> Open & edit</Link>} onRename={() => setRenaming({ file: f, kind: "files" })} onDelete={() => setDeleting({ file: f, kind: "files" })} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <RenameDialog file={renaming?.file ?? null} kind={renaming?.kind ?? "fields"} onClose={() => setRenaming(null)} />
      <DeleteDialog file={deleting?.file ?? null} kind={deleting?.kind ?? "fields"} onClose={() => setDeleting(null)} />
      <PaywallDialog kind={paywall} plan={plan} onClose={() => setPaywall(null)} />
    </AppShell>
  );
}

function RowMenu({ name, open, onRename, onDelete }: { name: string; open: React.ReactNode; onRename: () => void; onDelete: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label={`Actions for ${name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>{open}</DropdownMenuItem>
        <DropdownMenuItem onSelect={onRename}><PencilLine /> Rename</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={onDelete}>
          <Trash2 /> Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
