import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { FileText, MoreHorizontal, PencilLine, Search, Trash2, ExternalLink } from "lucide-react";

import { AppShell, PageHeading } from "@/components/app/AppShell";
import { DeleteDialog, RenameDialog } from "@/components/app/FileActions";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { filledLabel, filesQuery, MAX_FILES, type FileSummary } from "@/lib/files";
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
  loader: ({ context }) => context.queryClient.ensureQueryData(filesQuery()),
  component: FilesPage,
});

function FilesPage() {
  const { data: files } = useSuspenseQuery(filesQuery());
  const [q, setQ] = useState("");
  const [renaming, setRenaming] = useState<FileSummary | null>(null);
  const [deleting, setDeleting] = useState<FileSummary | null>(null);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? files.filter((f) => f.name.toLowerCase().includes(s)) : files;
  }, [files, q]);

  return (
    <AppShell>
      <PageHeading eyebrow={`${files.length} of ${MAX_FILES} files used`} title="My files">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search files" className="h-11 rounded-full bg-card pl-10" aria-label="Search files" />
        </div>
      </PageHeading>

      {!files.length ? (
        <EmptyFiles />
      ) : !shown.length ? (
        <p className="py-16 text-center text-sm text-muted-foreground">No files match “{q}”.</p>
      ) : (
        <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
          <div className="hidden grid-cols-[1fr_110px_150px_150px_56px] gap-4 border-b border-border px-6 py-3 text-xs font-medium text-muted-foreground md:grid">
            <span>Name</span><span>Details filled</span><span>Last edited</span><span>Created</span><span />
          </div>
          <ul className="divide-y divide-border">
            {shown.map((f) => (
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
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="rounded-full" aria-label={`Actions for ${f.name}`}>
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link to="/tool" search={{ file: f.id }}><ExternalLink /> Open & edit</Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setRenaming(f)}><PencilLine /> Rename</DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(f)}>
                      <Trash2 /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        </div>
      )}

      <RenameDialog file={renaming} onClose={() => setRenaming(null)} />
      <DeleteDialog file={deleting} onClose={() => setDeleting(null)} />
    </AppShell>
  );
}
