import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Home, Loader2, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_HOME, HOME_FIELD_MAX, type HomeContent } from "@/lib/home-content";
import { homeContentQuery, saveHomeContent } from "@/lib/home.functions";

type Field = { key: keyof HomeContent; label: string; long?: boolean };

const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: "Top section",
    fields: [
      { key: "topNote", label: "Note at the top right" },
      { key: "eyebrow", label: "Small heading" },
      { key: "headline", label: "Main heading" },
      { key: "headlineAccent", label: "Main heading – green part" },
      { key: "intro", label: "Introduction", long: true },
      { key: "feature1", label: "Highlight 1" },
      { key: "feature2", label: "Highlight 2" },
      { key: "feature3", label: "Highlight 3" },
    ],
  },
  {
    title: "Choice cards",
    fields: [
      { key: "chooseTitle", label: "Question above the cards" },
      { key: "guestTitle", label: "Guest card – title" },
      { key: "guestBadge", label: "Guest card – badge" },
      { key: "guestText", label: "Guest card – text", long: true },
      { key: "loginTitle", label: "Login card – title" },
      { key: "loginBadge", label: "Login card – badge" },
      { key: "loginText", label: "Login card – text", long: true },
      { key: "privacyNote", label: "Note under the cards", long: true },
    ],
  },
  { title: "Footer", fields: [{ key: "footer", label: "Footer name" }] },
];

export function HomeEditor() {
  const qc = useQueryClient();
  const save = useServerFn(saveHomeContent);
  const { data, isLoading } = useQuery(homeContentQuery());
  const [form, setForm] = useState<HomeContent>(DEFAULT_HOME);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const dirty = !!data && JSON.stringify(form) !== JSON.stringify(data);

  async function onSave() {
    setBusy(true);
    try {
      const saved = await save({ data: form });
      qc.setQueryData(homeContentQuery().queryKey, saved);
      setForm(saved);
      toast.success("Home page saved. Visitors see the new text now.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the home page.");
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return <Loader2 className="size-6 animate-spin text-brand" />;

  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
        <Home className="size-5 text-brand" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Home page</h2>
          <p className="text-xs text-muted-foreground">Edit the words visitors see on the welcome page. Empty boxes use the original text.</p>
        </div>
        <Button variant="pill" className="h-9 px-4" asChild>
          <a href="/" target="_blank" rel="noreferrer">
            <ExternalLink /> View page
          </a>
        </Button>
        <Button variant="pill" className="h-9 px-4" onClick={() => setForm(DEFAULT_HOME)} disabled={busy}>
          <RotateCcw /> Original text
        </Button>
        <Button variant="ink" className="h-9 px-5" onClick={() => void onSave()} disabled={busy || !dirty}>
          {busy ? <Loader2 className="animate-spin" /> : <Save />} Save
        </Button>
      </div>

      <div className="grid gap-8 p-5 sm:p-6">
        {GROUPS.map((g) => (
          <fieldset key={g.title} className="grid gap-4">
            <legend className="mb-1 text-xs font-semibold tracking-[0.14em] text-brand uppercase">{g.title}</legend>
            <div className="grid gap-4 md:grid-cols-2">
              {g.fields.map((f) => (
                <div key={f.key} className={f.long ? "grid gap-2 md:col-span-2" : "grid gap-2"}>
                  <Label htmlFor={`home-${f.key}`}>{f.label}</Label>
                  {f.long ? (
                    <Textarea
                      id={`home-${f.key}`}
                      rows={2}
                      maxLength={HOME_FIELD_MAX}
                      value={form[f.key]}
                      placeholder={DEFAULT_HOME[f.key]}
                      onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                    />
                  ) : (
                    <Input
                      id={`home-${f.key}`}
                      maxLength={HOME_FIELD_MAX}
                      value={form[f.key]}
                      placeholder={DEFAULT_HOME[f.key]}
                      onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                    />
                  )}
                </div>
              ))}
            </div>
          </fieldset>
        ))}
      </div>
    </section>
  );
}
