import { createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";

import { ActivityRow } from "@/components/app/ActivityList";
import { AppShell, PageHeading } from "@/components/app/AppShell";
import { activityQuery, type ActivityItem } from "@/lib/files";
import { dayLabel } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/activity")({
  head: () => ({
    meta: [
      { title: "Activity — Transfer Set" },
      { name: "description", content: "A history of every file you created, saved, renamed or deleted." },
      { property: "og:title", content: "Activity — Transfer Set" },
      { property: "og:description", content: "A history of every file you created, saved, renamed or deleted." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(activityQuery()),
  component: ActivityPage,
});

function ActivityPage() {
  const { data } = useSuspenseQuery(activityQuery());
  const groups: { day: string; items: ActivityItem[] }[] = [];
  for (const a of data) {
    const day = dayLabel(a.created_at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(a);
    else groups.push({ day, items: [a] });
  }

  return (
    <AppShell>
      <PageHeading eyebrow="History" title="Activity" />
      {!groups.length ? (
        <p className="rounded-3xl border border-dashed border-border px-6 py-16 text-center text-sm text-muted-foreground">
          No activity yet. Creating, saving, renaming or deleting a file is recorded here.
        </p>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.day} className="rounded-3xl border border-border bg-card px-5 py-3 shadow-card sm:px-6">
              <h2 className="pt-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">{g.day}</h2>
              <ul className="divide-y divide-border">
                {g.items.map((a) => <ActivityRow key={a.id} item={a} exactTime />)}
              </ul>
            </section>
          ))}
        </div>
      )}
    </AppShell>
  );
}
