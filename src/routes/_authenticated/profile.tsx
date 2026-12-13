import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronRight, Loader2, LogOut, Mail, ScrollText, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { ActivityRow } from "@/components/app/ActivityList";
import { AppShell } from "@/components/app/AppShell";
import { GoogleLogo } from "@/components/app/GoogleButton";
import { UserAvatar } from "@/components/app/UserMenu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { displayName, signOut, useAuth } from "@/lib/auth";
import { activityQuery, filesQuery, profileQuery, updateProfileName } from "@/lib/files";
import { ago, longDate } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/profile")({
  head: () => ({
    meta: [
      { title: "My profile — Transfer Set" },
      { name: "description", content: "Your account details and recent activity." },
      { property: "og:title", content: "My profile — Transfer Set" },
      { property: "og:description", content: "Your account details and recent activity." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: ({ context }) =>
    Promise.all([context.queryClient.ensureQueryData(filesQuery()), context.queryClient.ensureQueryData(activityQuery())]),
  component: ProfilePage,
});

function ProfilePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: profile } = useSuspenseQuery(profileQuery(user!.id));
  const { data: files } = useSuspenseQuery(filesQuery());
  const { data: activity } = useSuspenseQuery(activityQuery());
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setName(profile?.full_name ?? displayName(user)), [profile, user]);

  const joined = profile?.created_at ?? user!.created_at ?? new Date().toISOString();
  const details = [
    { icon: Mail, label: "Email", value: user!.email },
    { icon: CalendarDays, label: "Member since", value: longDate(joined) },
    { icon: ShieldCheck, label: "Last sign-in", value: user!.last_sign_in_at ? ago(user!.last_sign_in_at) : "—" },
  ];

  return (
    <AppShell>
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <section className="rounded-3xl border border-border bg-card p-6 shadow-card animate-rise">
          <div className="flex flex-col items-center text-center">
            <UserAvatar size="size-24" />
            <h1 className="mt-4 font-display text-3xl">{displayName(user, profile?.full_name)}</h1>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-muted-foreground">
              <GoogleLogo /> Signed in with Google
            </p>
          </div>
          <dl className="mt-6 space-y-3 border-t border-border pt-5">
            {details.map(({ icon: Icon, label, value }) => (
              <div key={label} className="flex items-center gap-3 text-sm">
                <Icon className="size-4 text-muted-foreground" />
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="ml-auto truncate font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded-2xl bg-secondary p-4">
              <div className="font-display text-4xl leading-none">{files.length}</div>
              <div className="mt-1 text-xs text-muted-foreground">Saved files</div>
            </div>
            <div className="rounded-2xl bg-secondary p-4">
              <div className="font-display text-4xl leading-none">{activity.length}</div>
              <div className="mt-1 text-xs text-muted-foreground">Recorded actions</div>
            </div>
          </div>
          <Button
            variant="pill"
            className="mt-6 h-11 w-full"
            onClick={async () => {
              await signOut(qc);
              navigate({ to: "/", replace: true });
            }}
          >
            <LogOut /> Sign out
          </Button>
        </section>

        <div className="grid content-start gap-6">
          <section className="rounded-3xl border border-border bg-card p-6 shadow-card">
            <h2 className="text-lg font-semibold">Account details</h2>
            <p className="mt-1 text-sm text-muted-foreground">Your email comes from your Google account and can't be changed here.</p>
            <form
              className="mt-5 grid gap-4 sm:grid-cols-2"
              onSubmit={async (e) => {
                e.preventDefault();
                if (name.trim().length > 80) {
                  toast.error("Display name can be at most 80 characters.");
                  return;
                }
                setBusy(true);
                try {
                  await updateProfileName(user!.id, name);
                  await qc.invalidateQueries({ queryKey: ["profile"] });
                  toast.success("Profile updated");
                } catch (er) {
                  toast.error(er instanceof Error ? er.message : "Couldn't update your profile.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="pname">Display name</Label>
                <Input id="pname" className="h-11" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="pemail">Email</Label>
                <Input id="pemail" className="h-11" value={user!.email ?? ""} disabled />
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" variant="ink" className="h-10 px-5" disabled={busy}>
                  {busy && <Loader2 className="animate-spin" />} Save changes
                </Button>
              </div>
            </form>
          </section>

          <section className="rounded-3xl border border-border bg-card p-6 shadow-card">
            <h2 className="text-lg font-semibold">Legal</h2>
            <p className="mt-1 text-sm text-muted-foreground">How we handle your data and the rules for using Transfer Set.</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Link to="/privacy" className="group flex items-center gap-3 rounded-2xl bg-secondary p-4 transition-colors hover:bg-secondary/70">
                <ShieldCheck className="size-5 text-brand" />
                <span className="flex-1 text-sm font-medium">Privacy Policy</span>
                <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link to="/terms" className="group flex items-center gap-3 rounded-2xl bg-secondary p-4 transition-colors hover:bg-secondary/70">
                <ScrollText className="size-5 text-brand" />
                <span className="flex-1 text-sm font-medium">Terms of Service</span>
                <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </section>

          <section className="rounded-3xl border border-border bg-card p-6 shadow-card">
            <h2 className="text-lg font-semibold">Recent activity</h2>
            {activity.length ? (
              <ul className="mt-1 divide-y divide-border">
                {activity.slice(0, 8).map((a) => <ActivityRow key={a.id} item={a} />)}
              </ul>
            ) : (
              <p className="py-6 text-sm text-muted-foreground">No activity yet.</p>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
