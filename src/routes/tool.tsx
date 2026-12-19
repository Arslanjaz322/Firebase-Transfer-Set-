import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, CircleDot, Cloud, FileText, LayoutDashboard, ListChecks, Loader2, Pencil, Save } from "lucide-react";
import { toast } from "sonner";

import { BrandMark } from "@/components/app/BrandMark";
import { PaywallDialog } from "@/components/app/PaywallDialog";
import { UserMenu } from "@/components/app/UserMenu";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ApiRequestError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import {
  createFile,
  createFileSave,
  errorMessage,
  FREE_FILE_SAVES,
  getFile,
  getFileSave,
  MAX_FILES,
  planQuery,
  renameFile,
  suggestFileName,
  untilLabel,
  updateFileContent,
  updateFileSave,
  validateFileName,
  type FileSavePayload,
  type SaveKind,
} from "@/lib/files";
import { fillOnly, TOOL_SRC, waitForBridge, type PdtBridge, type ToolState } from "@/lib/tool-bridge";

type ToolSearch = { file?: string; filesave?: string; new?: boolean };

export const Route = createFileRoute("/tool")({
  validateSearch: (s: Record<string, unknown>): ToolSearch => {
    const out: ToolSearch = {};
    if (typeof s["file"] === "string" && /^[0-9a-f-]{36}$/i.test(s["file"])) out.file = s["file"];
    if (typeof s["filesave"] === "string" && /^[0-9a-f-]{36}$/i.test(s["filesave"])) out.filesave = s["filesave"];
    if (s["new"] === true || s["new"] === "true" || s["new"] === 1) out.new = true;
    return out;
  },
  head: () => ({
    meta: [
      { title: "Document editor — Transfer Set" },
      { name: "description", content: "Fill in party details, choose a document set and print property documents." },
      { property: "og:title", content: "Document editor — Transfer Set" },
      { property: "og:description", content: "Fill in party details, choose a document set and print property documents." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ToolPage,
});

type FileMeta = { id: string; name: string };

const imagesNote = (n: number) => (n > 0 ? ` with ${n} uploaded ${n === 1 ? "image" : "images"}` : "");

function ToolPage() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, loading } = useAuth();

  const frameRef = useRef<HTMLIFrameElement>(null);
  const [bridge, setBridge] = useState<PdtBridge | null>(null);
  const [file, setFile] = useState<FileMeta | null>(null); // the open "field save"
  const [fileSave, setFileSave] = useState<FileMeta | null>(null); // the open "file save"
  const [paywall, setPaywall] = useState<SaveKind | null>(null);
  const [nameKind, setNameKind] = useState<SaveKind>("fields");
  const { data: plan } = useQuery({ ...planQuery(), enabled: !!user });
  const [opening, setOpening] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [nameDialog, setNameDialog] = useState<null | "create" | "rename">(null);
  const [nameValue, setNameValue] = useState("");
  const baseline = useRef("");
  const handled = useRef<string>("");

  const snapshot = useCallback(() => (bridge ? JSON.stringify(fillOnly(bridge.getState())) : ""), [bridge]);
  const markClean = useCallback(() => {
    baseline.current = snapshot();
    setDirty(false);
  }, [snapshot]);

  // Load the tool and attach to its connector.
  const onFrameLoad = useCallback(async () => {
    const frame = frameRef.current;
    if (!frame) return;
    try {
      setBridge(await waitForBridge(frame));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The document tool did not load.");
    }
  }, []);
  useEffect(() => {
    void onFrameLoad();
  }, [onFrameLoad]);

  // Open a saved file / start a new one, once auth and the tool are ready.
  useEffect(() => {
    if (!bridge || loading) return;
    const key = `${search.file ?? ""}|${search.filesave ?? ""}|${search.new ? 1 : 0}|${user?.id ?? ""}`;
    if (handled.current === key) return;
    handled.current = key;

    if (search.file) {
      if (!user) {
        navigate({ to: "/auth", search: { redirect: `/tool?file=${search.file}` }, replace: true });
        return;
      }
      if (file?.id === search.file) return;
      setOpening(true);
      getFile(search.file)
        .then((row) => {
          if (!row) {
            toast.error("That file could not be found in your account.");
            navigate({ to: "/files", replace: true });
            return;
          }
          bridge.setState((row.data ?? {}) as ToolState);
          setFile({ id: row.id, name: row.name });
          setFileSave(null);
          markClean();
        })
        .catch(() => toast.error("Couldn't open the file. Please try again."))
        .finally(() => setOpening(false));
      return;
    }

    if (search.filesave) {
      if (!user) {
        navigate({ to: "/auth", search: { redirect: `/tool?filesave=${search.filesave}` }, replace: true });
        return;
      }
      if (fileSave?.id === search.filesave) return;
      setOpening(true);
      getFileSave(search.filesave)
        .then((row) => {
          if (!row) {
            toast.error("That file could not be found in your account.");
            navigate({ to: "/files", replace: true });
            return;
          }
          bridge.setState({
            v: 1,
            form: row.form.form,
            applied: row.form.applied,
            shown: row.form.shown,
            cats: row.cats,
            doc: { v: 2, pages: row.pages },
          } as ToolState);
          setFileSave({ id: row.id, name: row.name });
          setFile(null);
          markClean();
        })
        .catch(() => toast.error("Couldn't open the file. Please try again."))
        .finally(() => setOpening(false));
      return;
    }

    if (search.new) {
      bridge.reset();
      setFile(null);
      setFileSave(null);
      markClean();
      navigate({ to: "/tool", search: {}, replace: true });
      handled.current = `|||${user?.id ?? ""}`;
      return;
    }
    if (!file) markClean();
  }, [bridge, loading, user, search.file, search.filesave, search.new, file, fileSave, navigate, markClean]);

  // Track unsaved changes.
  useEffect(() => {
    if (!bridge) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = bridge.onChange(() => {
      clearTimeout(t);
      t = setTimeout(() => setDirty(snapshot() !== baseline.current), 350);
    });
    return () => {
      clearTimeout(t);
      off();
    };
  }, [bridge, snapshot]);

  const refreshAfterSave = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["files"] });
    queryClient.invalidateQueries({ queryKey: ["filesaves"] });
    queryClient.invalidateQueries({ queryKey: ["activity"] });
    queryClient.invalidateQueries({ queryKey: ["plan"] });
  }, [queryClient]);

  /** Latest numbers from the server (falls back to the cached plan if the call fails). */
  const freshPlan = useCallback(async () => {
    try {
      return await queryClient.fetchQuery({ ...planQuery(), staleTime: 0 });
    } catch {
      return plan;
    }
  }, [queryClient, plan]);

  /** "Field save": only the filled-in details. Free for the first 10 saves. */
  const saveFields = useCallback(async () => {
    if (!bridge || saving || !user) return;
    if (!file) {
      const p = await freshPlan();
      if (p && !p.fields.unlimited && p.fields.used >= p.fields.free) {
        setPaywall("fields");
        return;
      }
      setNameKind("fields");
      setNameValue(suggestFileName(bridge.getState().form));
      setNameDialog("create");
      return;
    }
    setSaving(true);
    try {
      await updateFileContent(file.id, JSON.parse(JSON.stringify(fillOnly(bridge.getState()))));
      markClean();
      refreshAfterSave();
      toast.success("Fields saved to your account");
    } catch (e) {
      console.error("[save]", e);
      toast.error(errorMessage(e, "Couldn't save. Please try again."));
    } finally {
      setSaving(false);
    }
  }, [bridge, saving, user, file, markClean, refreshAfterSave, freshPlan]);

  /** The pages of the selected document category plus the details they were built from. */
  const collectFile = useCallback((): (FileSavePayload & { images: number }) | null => {
    if (!bridge) return null;
    const { images = 0, ...fp } = JSON.parse(JSON.stringify(bridge.filePayload())) as { cats: string[]; catNames: string[]; pages: unknown[]; images?: number };
    if (!fp.cats.length) {
      toast.error("Select a Document Category first, then save the file.");
      return null;
    }
    if (!fp.pages.length) {
      toast.error("The selected category has no pages to save.");
      return null;
    }
    const st = JSON.parse(JSON.stringify(bridge.getState())) as ToolState;
    return { ...fp, form: st.form, applied: st.applied, shown: st.shown, images };
  }, [bridge]);

  /** "File save": the generated file of the chosen category. 1 free; the 2nd needs a payment, then no limit. */
  const saveFile = useCallback(async () => {
    if (!bridge || saving || !user) return;
    const data = collectFile();
    if (!data) return;
    if (!fileSave) {
      const p = await freshPlan();
      if (p && !p.files.unlimited && p.files.used >= p.files.free) {
        setPaywall("files");
        return;
      }
      const base = suggestFileName(data.form);
      setNameKind("files");
      setNameValue(`${base} — ${data.catNames.join(", ")}`.slice(0, 120));
      setNameDialog("create");
      return;
    }
    setSaving(true);
    try {
      const { images, ...payload } = data;
      await updateFileSave(fileSave.id, payload);
      refreshAfterSave();
      toast.success(`File saved to your account${imagesNote(images)}`);
    } catch (e) {
      console.error("[save]", e);
      toast.error(errorMessage(e, "Couldn't save. Please try again."));
    } finally {
      setSaving(false);
    }
  }, [bridge, saving, user, fileSave, collectFile, refreshAfterSave, freshPlan]);

  async function submitName() {
    if (!bridge) return;
    const err = validateFileName(nameValue);
    if (err) {
      toast.error(err);
      return;
    }
    setSaving(true);
    try {
      if (nameDialog === "create" && nameKind === "files") {
        const data = collectFile();
        if (!data) return;
        const { images, ...payload } = data;
        const row = await createFileSave(nameValue, payload);
        setFileSave({ id: row.id, name: row.name });
        handled.current = `|${row.id}|0|${user?.id ?? ""}`;
        if (!file) {
          try {
            window.history.replaceState(window.history.state, "", `/tool?filesave=${row.id}`);
          } catch {
            /* the address bar is cosmetic */
          }
        } else {
          handled.current = `${file.id}||0|${user?.id ?? ""}`;
        }
        toast.success(`File saved to My files${imagesNote(images)}`);
      } else if (nameDialog === "create") {
        // Plain JSON copy: guarantees only simple, serializable values leave the tool's iframe.
        const payload = JSON.parse(JSON.stringify(fillOnly(bridge.getState()))) as ToolState;
        const row = await createFile(nameValue, payload);
        setFile({ id: row.id, name: row.name });
        markClean();
        handled.current = `${row.id}||0|${user?.id ?? ""}`;
        // The file is already saved. Update the address bar without a router navigation, so no
        // route loader / server function runs and nothing there can turn a good save into an error.
        try {
          window.history.replaceState(window.history.state, "", `/tool?file=${row.id}`);
        } catch {
          /* the address bar is cosmetic */
        }
        toast.success("Fields saved to My files");
      } else if (file) {
        await renameFile(file.id, nameValue);
        setFile({ ...file, name: nameValue.trim() });
        toast.success("File renamed");
      }
      setNameDialog(null);
      refreshAfterSave();
    } catch (e) {
      console.error("[save]", e);
      if (e instanceof ApiRequestError && e.code === "payment_required") {
        setNameDialog(null);
        setPaywall(e.kind ?? nameKind);
        refreshAfterSave();
      } else {
        toast.error(errorMessage(e, "Couldn't save. Please try again."));
      }
    } finally {
      setSaving(false);
    }
  }

  // Ctrl/Cmd+S inside the tool saves to the account.
  useEffect(() => {
    const doc = frameRef.current?.contentDocument;
    if (!bridge || !doc || !user) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveFields();
      }
    };
    doc.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onKey);
    return () => {
      doc.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onKey);
    };
  }, [bridge, saveFields, user]);

  useBlocker({
    shouldBlockFn: ({ next }) => {
      if (!dirty || !user || next.pathname === "/tool") return false;
      return !window.confirm("You have unsaved changes. Leave without saving?");
    },
    enableBeforeUnload: () => dirty && !!user,
  });

  const status = !user ? null : saving ? (
    <span className="inline-flex items-center gap-1.5"><Loader2 className="size-3.5 animate-spin" /> Saving…</span>
  ) : dirty ? (
    <span className="inline-flex items-center gap-1.5 text-warning"><CircleDot className="size-3.5" /> Unsaved changes</span>
  ) : file ? (
    <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-brand" /> Fields saved{fileSave ? " · file saved" : ""}</span>
  ) : fileSave ? (
    <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-brand" /> File saved</span>
  ) : (
    <span>Not saved yet</span>
  );

  return (
    <div className="flex h-dvh flex-col bg-background">
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-2 sm:gap-3 sm:px-4">
        <Button asChild variant="ghost" size="icon" className="rounded-full" aria-label="Back to welcome screen" title="Welcome screen">
          <Link to="/"><ArrowLeft /></Link>
        </Button>
        {user && (
          <Button asChild variant="ghost" size="icon" className="rounded-full" aria-label="Dashboard" title="Dashboard">
            <Link to="/dashboard"><LayoutDashboard /></Link>
          </Button>
        )}
        <BrandMark compact className="hidden sm:inline-flex" />

        <div className="min-w-0 flex-1 sm:ml-2">
          {user ? (
            <>
              <button
                type="button"
                disabled={!file}
                onClick={() => {
                  if (!file) return;
                  setNameValue(file.name);
                  setNameDialog("rename");
                }}
                className="group flex max-w-full items-center gap-1.5 truncate text-left text-sm font-semibold disabled:cursor-default"
                title={file ? "Rename file" : undefined}
              >
                <span className="truncate">{file?.name ?? fileSave?.name ?? "New document"}</span>
                {file && <Pencil className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />}
              </button>
              <div className="text-xs text-muted-foreground">{status}</div>
            </>
          ) : (
            <>
              <div className="text-sm font-semibold">Guest mode</div>
              <div className="truncate text-xs text-muted-foreground">Your work stays on this device.</div>
            </>
          )}
        </div>

        {user && (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ink" className="h-9 px-4" disabled={!bridge || saving || opening}>
                  {saving ? <Loader2 className="animate-spin" /> : <Save />}
                  <span>Save</span>
                  <ChevronDown className="size-3.5 opacity-80" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">Choose what to save</DropdownMenuLabel>
                <DropdownMenuItem className="items-start gap-3 py-2.5" onSelect={() => void saveFields()}>
                  <ListChecks className="mt-0.5 size-4 shrink-0" />
                  <span className="grid">
                    <span className="font-semibold">Save fields</span>
                    <span className="text-xs text-muted-foreground">
                      Only the details you filled in.{" "}
                      {plan ? (plan.fields.unlimited ? `Unlimited until ${untilLabel(plan.fields.expiresAt)}.` : plan.fields.expired ? "Monthly plan ended - renew." : `${Math.min(plan.fields.used, plan.fields.free)} of ${plan.fields.free} free used.`) : `${MAX_FILES} free.`}
                    </span>
                  </span>
                </DropdownMenuItem>
                <DropdownMenuItem className="items-start gap-3 py-2.5" onSelect={() => void saveFile()}>
                  <FileText className="mt-0.5 size-4 shrink-0" />
                  <span className="grid">
                    <span className="font-semibold">Save file</span>
                    <span className="text-xs text-muted-foreground">
                      The file of the selected category, with any uploaded PDF / JPG / PNG.{" "}
                      {plan ? (plan.files.unlimited ? `Unlimited until ${untilLabel(plan.files.expiresAt)}.` : plan.files.expired ? "Monthly plan ended - renew." : `${Math.min(plan.files.used, plan.files.free)} of ${plan.files.free} free used.`) : `${FREE_FILE_SAVES} free.`}
                    </span>
                  </span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <UserMenu />
          </>
        )}
      </header>

      <div className="relative flex-1">
        {(!bridge || opening) && (
          <div className="absolute inset-0 z-10 grid place-items-center bg-background">
            <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
              <Loader2 className="size-6 animate-spin text-brand" />
              {opening ? "Opening your file…" : "Loading the document tool…"}
            </div>
          </div>
        )}
        <iframe
          ref={frameRef}
          src={TOOL_SRC}
          title="Transfer Set"
          className="absolute inset-0 size-full border-0"
        />
      </div>

      <Dialog open={nameDialog !== null} onOpenChange={(o) => !o && setNameDialog(null)}>
        <DialogContent className="sm:max-w-md">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitName();
            }}
          >
            <DialogHeader>
              <DialogTitle>{nameDialog === "rename" ? "Rename file" : nameKind === "files" ? "Save file to My files" : "Save fields to My files"}</DialogTitle>
              <DialogDescription>
                {nameDialog === "rename" ? "Choose a new name for this file." : (
                  <span className="inline-flex items-center gap-1.5"><Cloud className="size-3.5" /> {nameKind === "files" ? "The pages of the selected category, including uploaded PDF / JPG / PNG images, are saved privately to your account." : "Your filled-in details are saved privately to your account."}</span>
                )}
              </DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              className="my-5 h-11"
              value={nameValue}
              maxLength={120}
              onChange={(e) => setNameValue(e.target.value)}
              aria-label="File name"
            />
            <DialogFooter>
              <Button type="button" variant="pill" onClick={() => setNameDialog(null)}>Cancel</Button>
              <Button type="submit" variant="ink" className="px-5" disabled={saving}>
                {saving && <Loader2 className="animate-spin" />} {nameDialog === "rename" ? "Rename" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <PaywallDialog kind={paywall} plan={plan} onClose={() => setPaywall(null)} />
    </div>
  );
}
