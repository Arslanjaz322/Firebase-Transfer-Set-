import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, Cloud, FilePlus2, FileText, History, Layers } from "lucide-react";

import { ActivityRow } from "@/components/app/ActivityList";
import { AppShell } from "@/components/app/AppShell";
import { EmptyFiles } from "@/components/app/EmptyFiles";
import { displayName, useAuth } from "@/lib/auth";
import { activityQuery, fileSavesQuery, filesQuery, filledLabel, MAX_FILES, planQuery, profileQuery } from "@/lib/files";
import { ago } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Transfer Set" },
      { name: "description", content: "Your saved property documents and recent activity." },
      { property: "og:title", content: "Dashboard — Transfer Set" },
      { property: "og:description", content: "Your saved property documents and recent activity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(filesQuery()),
      context.queryClient.ensureQueryData(fileSavesQuery()),
      context.queryClient.ensureQueryData(activityQuery()),
    ]),
  component: Dashboard,
});

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function Dashboard() {
  const { user } = useAuth();
  const { data: files } = useSuspenseQuery(filesQuery());
  const { data: fileSaves } = useSuspenseQuery(fileSavesQuery());
  const { data: plan } = useQuery(planQuery());
  const { data: activity } = useSuspenseQuery(activityQuery());
  const { data: profile } = useSuspenseQuery(profileQuery(user!.id));
  const name = displayName(user, profile?.full_name).split(" ")[0];
  const weekAgo = Date.now() - 7 * 864e5;
  const thisWeek = activity.filter((a) => new Date(a.created_at).getTime() > weekAgo && a.action !== "deleted").length;
  const filled = files.reduce((n, f) => n + (f.filled_count || 0), 0);

  const stats = [
    { label: plan?.fields.unlimited ? "Saved fields (unlimited)" : `Saved fields (${plan?.fields.free ?? MAX_FILES} free)`, value: files.length, icon: FileText },
    { label: plan?.files.unlimited ? "Saved files (unlimited)" : `Saved files (${plan?.files.free ?? 1} free)`, value: fileSaves.length, icon: FileText },
    { label: "Details filled in", value: filled, icon: Layers },
    { label: "Changes this week", value: thisWeek, icon: History },
  ];

  return (
    <AppShell>
      <div className="mb-10 animate-rise">
        <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-brand uppercase">Dashboard</p>
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">
          {greeting()}, {name}.
        </h1>
        <p className="mt-2 text-muted-foreground">
          {files[0] ? <>You last worked on <span className="font-medium text-foreground">{files[0].name}</span> {ago(files[0].updated_at)}.</> : "Start your first document — it will be saved here."}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-2xl border border-border bg-card p-5 shadow-card">
            <div className="flex items-center justify-between text-sm text-muted-foreground">
              {label} <Icon className="size-4" />
            </div>
            <div className="mt-3 font-display text-5xl leading-none">{value}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Recent files</h2>
            <Link to="/files" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
              All files <ArrowRight className="size-4" />
            </Link>
          </div>
          {files.length ? (
            <ul className="divide-y divide-border">
              {files.slice(0, 6).map((f) => (
                <li key={f.id}>
                  <Link to="/tool" search={{ file: f.id }} className="group flex items-center gap-3 py-3">
                    <span className="grid h-11 w-9 shrink-0 place-items-center rounded-md border border-border bg-background ruled">
                      <FileText className="size-4 text-muted-foreground" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold group-hover:underline">{f.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {filledLabel(f.filled_count)} · edited {ago(f.updated_at)}
                      </span>
                    </span>
                    <ArrowRight className="size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyFiles />
          )}
        </section>

        <div className="grid content-start gap-6">
          <Link
            to="/tool"
            search={{ new: true }}
            className="group relative overflow-hidden rounded-3xl bg-ink p-6 text-primary-foreground shadow-sheet"
          >
            <FilePlus2 className="size-6" />
            <h2 className="mt-6 text-xl font-semibold">Start a new document</h2>
            <p className="mt-1 text-sm text-primary-foreground/70">Opens the tool with fresh templates.</p>
            <ArrowRight className="absolute top-6 right-6 size-5 transition-transform group-hover:translate-x-1" />
          </Link>

          <Link to="/records" className="group relative rounded-3xl border border-border bg-card p-6 shadow-card">
            <Cloud className="size-6 text-brand" />
            <h2 className="mt-4 text-lg font-semibold">Records in Google Drive</h2>
            <p className="mt-1 text-sm text-muted-foreground">Save records with images and PDFs, then download or share them.</p>
            <ArrowRight className="absolute top-6 right-6 size-5 transition-transform group-hover:translate-x-1" />
          </Link>

          <section className="rounded-3xl border border-border bg-card p-5 shadow-card sm:p-6">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-lg font-semibold">Recent activity</h2>
              <Link to="/activity" className="text-sm text-muted-foreground hover:text-foreground">View all</Link>
            </div>
            {activity.length ? (
              <ul className="divide-y divide-border">
                {activity.slice(0, 5).map((a) => <ActivityRow key={a.id} item={a} />)}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">Nothing yet. Saving a file adds it here.</p>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
