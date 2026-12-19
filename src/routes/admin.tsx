import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileText, History, KeyRound, LayoutTemplate, Loader2, LogOut, ShieldCheck, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";

import { BrandMark } from "@/components/app/BrandMark";
import { BrandingEditor } from "@/components/app/BrandingEditor";
import { HomeEditor } from "@/components/app/HomeEditor";
import { PaymentsPanel } from "@/components/app/PaymentsPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { adminLogin, adminLogout, adminOverview, adminStatus } from "@/lib/admin.functions";
import { ACTION_LABEL, type ActivityItem } from "@/lib/files";
import { ago, longDate } from "@/lib/format";
import { TOOL_SRC, waitForBridge } from "@/lib/tool-bridge";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Owner panel — Transfer Set" },
      { name: "description", content: "Private owner panel." },
      { property: "og:title", content: "Owner panel — Transfer Set" },
      { property: "og:description", content: "Private owner panel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const status = useServerFn(adminStatus);
  const { data, isLoading } = useQuery({ queryKey: ["admin-status"], queryFn: () => status() });

  if (isLoading || !data) {
    return (
      <div className="grid min-h-dvh place-items-center bg-background">
        <Loader2 className="size-6 animate-spin text-brand" />
      </div>
    );
  }
  if (!data.configured) return <NotConfigured />;
  return data.authorized ? <AdminPanel /> : <AdminLogin />;
}

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-5 py-16">
      <div className="w-full max-w-[350px] animate-rise">{children}</div>
    </div>
  );
}

function NotConfigured() {
  return (
    <Frame>
      <div className="text-center">
        <ShieldCheck className="mx-auto size-8 text-brand" />
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Owner panel isn't set up yet</h1>
        <p className="mt-2 text-sm text-muted-foreground">The owner username and password still need to be added in the website settings.</p>
      </div>
    </Frame>
  );
}

function AdminLogin() {
  const login = useServerFn(adminLogin);
  const qc = useQueryClient();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <Frame>
      <div className="mb-8 flex flex-col items-center text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-ink text-primary-foreground shadow-ink">
          <KeyRound className="size-5" />
        </span>
        <h1 className="mt-5 text-2xl font-semibold tracking-tight">Owner sign in</h1>
        <p className="mt-2 text-sm text-muted-foreground">Restricted area. Only the website owner can continue.</p>
      </div>
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            const r = await login({ data: { username, password } });
            if (r.ok) {
              setPassword("");
              await qc.invalidateQueries({ queryKey: ["admin-status"] });
            } else setError(r.error);
          } catch {
            setError("Sign-in failed. Please try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="grid gap-2">
          <Label htmlFor="au">Username</Label>
          <Input id="au" autoComplete="username" className="h-12 rounded-full bg-secondary px-5" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ap">Password</Label>
          <Input id="ap" type="password" autoComplete="current-password" className="h-12 rounded-full bg-secondary px-5" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </div>
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        <Button type="submit" variant="ink" size="xl" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />} Continue
        </Button>
      </form>
      <p className="mt-6 text-center text-xs text-muted-foreground">
        Not the owner? <Link to="/" className="text-foreground underline">Go to the website</Link>
      </p>
    </Frame>
  );
}

function AdminPanel() {
  const overview = useServerFn(adminOverview);
  const logout = useServerFn(adminLogout);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: ["admin-overview"], queryFn: () => overview() });

  async function signOutAdmin() {
    await logout();
    qc.removeQueries({ queryKey: ["admin-overview"] });
    await qc.invalidateQueries({ queryKey: ["admin-status"] });
  }

  return (
    <div className="min-h-dvh bg-background bg-paper">
      <header className="border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:px-6">
          <BrandMark compact />
          <span className="rounded-full bg-ink px-3 py-1 text-xs font-semibold text-primary-foreground">Owner panel</span>
          <Button variant="pill" className="ml-auto h-9 px-4" onClick={() => void signOutAdmin()}>
            <LogOut /> Sign out
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <h1 className="mb-6 font-display text-4xl sm:text-5xl">Website overview</h1>
        <Tabs defaultValue="overview">
          <TabsList className="mb-6 h-11 rounded-full p-1">
            <TabsTrigger value="overview" className="rounded-full px-4">Overview</TabsTrigger>
            <TabsTrigger value="users" className="rounded-full px-4">Users</TabsTrigger>
            <TabsTrigger value="payments" className="rounded-full px-4">Payments</TabsTrigger>
            <TabsTrigger value="home" className="rounded-full px-4">Home page</TabsTrigger>
            <TabsTrigger value="logo" className="rounded-full px-4">Logo</TabsTrigger>
            <TabsTrigger value="templates" className="rounded-full px-4">Templates</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            {isLoading ? <Loader2 className="size-6 animate-spin text-brand" /> : error || !data ? (
              <p className="text-sm text-destructive">Couldn't load the overview. Try signing in again.</p>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { label: "Registered users", value: data.totals.users, icon: Users },
                    { label: "New this week", value: data.totals.newUsers, icon: UserPlus },
                    { label: "Saved files", value: data.totals.files, icon: FileText },
                    { label: "Actions this week", value: data.totals.actionsThisWeek, icon: History },
                  ].map(({ label, value, icon: Icon }) => (
                    <div key={label} className="rounded-2xl border border-border bg-card p-5 shadow-card">
                      <div className="flex items-center justify-between text-sm text-muted-foreground">{label} <Icon className="size-4" /></div>
                      <div className="mt-3 font-display text-5xl leading-none">{value}</div>
                    </div>
                  ))}
                </div>
                <section className="mt-6 rounded-3xl border border-border bg-card p-6 shadow-card">
                  <h2 className="text-lg font-semibold">Latest activity</h2>
                  {data.recent.length ? (
                    <ul className="mt-2 divide-y divide-border">
                      {data.recent.map((a) => (
                        <li key={a.id} className="flex items-center gap-3 py-3 text-sm">
                          <span className="min-w-0 flex-1 truncate">
                            <span className="font-medium">{a.who}</span>{" "}
                            <span className="text-muted-foreground">{ACTION_LABEL[a.action as ActivityItem["action"]].toLowerCase()}</span>{" "}
                            <span className="font-medium">{a.document_name}</span>
                          </span>
                          <time className="shrink-0 text-xs text-muted-foreground">{ago(a.created_at)}</time>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="py-6 text-sm text-muted-foreground">No activity yet.</p>}
                </section>
              </>
            )}
          </TabsContent>

          <TabsContent value="users">
            {data && (
              <div className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
                <div className="hidden grid-cols-[1fr_120px_140px_140px] gap-4 border-b border-border px-6 py-3 text-xs font-medium text-muted-foreground md:grid">
                  <span>User</span><span>Files</span><span>Joined</span><span>Last active</span>
                </div>
                {data.users.length ? (
                  <ul className="divide-y divide-border">
                    {data.users.map((u) => (
                      <li key={u.id} className="grid gap-1 px-4 py-3 sm:px-6 md:grid-cols-[1fr_120px_140px_140px] md:items-center md:gap-4">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold">{u.full_name || "—"}</div>
                          <div className="truncate text-xs text-muted-foreground">{u.email}</div>
                        </div>
                        <span className="text-sm text-muted-foreground"><span className="md:hidden">Files: </span>{u.file_count}</span>
                        <span className="text-sm text-muted-foreground"><span className="md:hidden">Joined: </span>{longDate(u.joined_at)}</span>
                        <span className="text-sm text-muted-foreground">
                          <span className="md:hidden">Last active: </span>
                          {u.last_activity_at ? ago(u.last_activity_at) : u.last_sign_in_at ? ago(u.last_sign_in_at) : "—"}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : <p className="px-6 py-10 text-sm text-muted-foreground">No users yet.</p>}
              </div>
            )}
          </TabsContent>

          <TabsContent value="payments">
            <PaymentsPanel />
          </TabsContent>

          <TabsContent value="home">
            <HomeEditor />
          </TabsContent>

          <TabsContent value="logo">
            <BrandingEditor />
          </TabsContent>

          <TabsContent value="templates">
            <TemplateEditor />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}

function TemplateEditor() {
  const ref = useRef<HTMLIFrameElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let cancelled = false;
    const frame = ref.current;
    if (!frame) return;
    waitForBridge(frame)
      .then(async (b) => {
        if (cancelled) return;
        await b.openTemplateAdmin();
        setState("ready");
      })
      .catch(() => {
        if (!cancelled) setState("error");
        toast.error("The template editor did not load.");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
        <LayoutTemplate className="size-5 text-brand" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Document templates</h2>
          <p className="text-xs text-muted-foreground">Changes you save here apply to every visitor and signed-in user.</p>
        </div>
        {state === "loading" && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
        <Button
          variant="pill"
          className="h-9 px-4"
          disabled={state !== "ready"}
          onClick={() => {
            const f = ref.current;
            if (f) void waitForBridge(f).then((b) => b.openTemplateAdmin());
          }}
        >
          Reopen editor
        </Button>
      </div>
      <iframe ref={ref} src={TOOL_SRC} title="Template editor" className="block h-[78dvh] w-full border-0" />
    </section>
  );
}
