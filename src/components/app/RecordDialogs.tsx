import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Download, ExternalLink, FileText, ImageIcon, Loader2, Pencil, Plus, Share2, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCEPTED_TYPES,
  createRecord,
  deleteAttachment,
  deleteRecord,
  downloadAll,
  downloadAttachment,
  fetchFileBlob,
  formatBytes,
  listAttachments,
  renameAttachment,
  splitFileName,
  todayISO,
  updateRecord,
  uploadAttachment,
  validateRecord,
  validateUpload,
  type DriveAttachment,
  type DriveRecord,
} from "@/lib/drive";
import { longDate } from "@/lib/format";

type OnError = (e: unknown, fb: string) => void;
export type ShareTarget = { id: string; title: string; kind: "record" | "file" };

/* ------------------------------------------------------------ file picker */

function FilePicker({ files, onChange, disabled }: { files: File[]; onChange: (f: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const add = (list: FileList | File[] | null) => {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      const bad = validateUpload(f);
      if (bad) toast.error(bad);
      else if (!next.some((x) => x.name === f.name && x.size === f.size)) next.push(f);
    }
    onChange(next);
  };

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!disabled) add(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center gap-2 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors ${over ? "border-brand bg-secondary" : "border-border"}`}
      >
        <Upload className="size-5 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Drop images or PDFs here, or</p>
        <Button type="button" variant="pill" className="h-9 px-4" disabled={disabled} onClick={() => input.current?.click()}>
          <Plus /> Choose files
        </Button>
        <input ref={input} type="file" multiple hidden accept={`${ACCEPTED_TYPES.join(",")},.pdf`} onChange={(e) => {
          add(e.target.files);
          e.target.value = "";
        }} />
        <p className="text-xs text-muted-foreground">Images and PDF, up to 25 MB each</p>
      </div>
      {files.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
              {f.type === "application/pdf" ? <FileText className="size-4 shrink-0 text-muted-foreground" /> : <ImageIcon className="size-4 shrink-0 text-muted-foreground" />}
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(f.size)}</span>
              <button type="button" disabled={disabled} className="rounded-full p-1 text-muted-foreground hover:bg-secondary" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ create / edit */

export function RecordFormDialog({
  open,
  record,
  onClose,
  onError,
  onSaved,
}: {
  open: boolean;
  record: DriveRecord | null; // null = create
  onClose: () => void;
  onError: OnError;
  onSaved: (r: DriveRecord) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [date, setDate] = useState(todayISO());
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(record?.name ?? "");
    setDate(record?.date ?? todayISO());
    setNotes(record?.notes ?? "");
    setFiles([]);
    setProgress("");
  }, [open, record]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateRecord(name, date);
    if (err) return toast.error(err);
    setBusy(true);
    try {
      setProgress(record ? "Saving…" : "Creating record…");
      const saved = record ? await updateRecord(record.id, { name, date, notes }) : await createRecord({ name, date, notes });
      let failed = 0;
      for (let i = 0; i < files.length; i++) {
        setProgress(`Uploading ${i + 1} of ${files.length}…`);
        try {
          await uploadAttachment(saved.id, files[i]!);
        } catch (er) {
          failed++;
          onError(er, `Couldn't upload ${files[i]!.name}.`);
        }
      }
      qc.invalidateQueries({ queryKey: ["drive-records"] });
      qc.invalidateQueries({ queryKey: ["drive-attachments", saved.id] });
      if (!failed) toast.success(record ? "Record updated in Google Drive" : "Record saved to Google Drive");
      onSaved(saved);
      onClose();
    } catch (er) {
      onError(er, "Couldn't save the record.");
    } finally {
      setBusy(false);
      setProgress("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{record ? "Edit record" : "Save a record"}</DialogTitle>
            <DialogDescription>Saved in your own Google Drive, in the “Transfer Set Records” folder.</DialogDescription>
          </DialogHeader>
          <div className="my-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="rec-name">Record name</Label>
              <Input id="rec-name" autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Plot 14, Sector F-11 transfer" className="h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rec-date">Date</Label>
              <Input id="rec-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rec-notes">Notes (optional)</Label>
              <Textarea id="rec-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Anything worth remembering about this record" />
            </div>
            <div className="space-y-1.5">
              <Label>{record ? "Add more images / PDFs" : "Images and PDFs"}</Label>
              <FilePicker files={files} onChange={setFiles} disabled={busy} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="pill" onClick={onClose} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="ink" className="px-5" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} {busy ? progress : record ? "Save changes" : "Save to Drive"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------------------------------------ detail */

function Thumb({ a }: { a: DriveAttachment }) {
  const [src, setSrc] = useState<string | null>(null);
  const isImage = a.mimeType.startsWith("image/") && a.mimeType !== "image/heic" && a.size < 10 * 1024 * 1024;
  useEffect(() => {
    if (!isImage) return;
    let url: string | null = null;
    let live = true;
    fetchFileBlob(a.id)
      .then((b) => {
        if (!live) return;
        url = URL.createObjectURL(b);
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [a.id, isImage]);

  if (src) return <img src={src} alt={a.name} className="h-full w-full object-cover" />;
  return (
    <div className="grid h-full w-full place-items-center bg-secondary text-muted-foreground">
      {a.mimeType === "application/pdf" ? <FileText className="size-8" /> : <ImageIcon className="size-8" />}
    </div>
  );
}

export function RecordDetailDialog({
  record,
  onClose,
  onEdit,
  onShare,
  onError,
}: {
  record: DriveRecord | null;
  onClose: () => void;
  onEdit: (r: DriveRecord) => void;
  onShare: (t: ShareTarget) => void;
  onError: OnError;
}) {
  const qc = useQueryClient();
  const [deleting, setDeleting] = useState(false);
  const [dlBusy, setDlBusy] = useState<string | null>(null);
  const [confirmRecord, setConfirmRecord] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const q = useQuery({
    queryKey: ["drive-attachments", record?.id],
    queryFn: () => listAttachments(record!.id),
    enabled: !!record,
  });

  useEffect(() => {
    if (q.error) onError(q.error, "Couldn't load the files.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.error]);

  useEffect(() => {
    setConfirmRecord(false);
    setRenamingId(null);
  }, [record?.id]);

  const startRename = (a: DriveAttachment) => {
    setRenamingId(a.id);
    setRenameValue(splitFileName(a.name)[0]);
  };

  const saveRename = (a: DriveAttachment) => {
    const [base, ext] = splitFileName(a.name);
    if (renameValue.trim() === base) return setRenamingId(null);
    guard(`r${a.id}`, async () => {
      await renameAttachment(a, renameValue);
      await qc.invalidateQueries({ queryKey: ["drive-attachments", record!.id] });
      setRenamingId(null);
      toast.success(`Renamed to ${renameValue.trim()}${ext}`);
    }, "Couldn't rename the file.");
  };

  const items = q.data ?? [];

  const guard = async (key: string, fn: () => Promise<void>, fb: string) => {
    setDlBusy(key);
    try {
      await fn();
    } catch (e) {
      onError(e, fb);
    } finally {
      setDlBusy(null);
    }
  };

  return (
    <Dialog open={!!record} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        {record && (
          <>
            <DialogHeader>
              <DialogTitle className="pr-6 font-display text-3xl leading-tight">{record.name}</DialogTitle>
              <DialogDescription>{longDate(record.date)}</DialogDescription>
            </DialogHeader>

            {record.notes && <p className="rounded-xl bg-secondary/60 p-3 text-sm whitespace-pre-wrap">{record.notes}</p>}

            <div className="flex flex-wrap gap-2">
              <Button variant="pill" className="h-9 px-4" onClick={() => onEdit(record)}><Pencil /> Edit / add files</Button>
              <Button variant="pill" className="h-9 px-4" onClick={() => onShare({ id: record.id, title: record.name, kind: "record" })}><Share2 /> Share record</Button>
              {items.length > 1 && (
                <Button variant="pill" className="h-9 px-4" disabled={dlBusy === "all"} onClick={() => guard("all", () => downloadAll(items), "Download failed.")}>
                  {dlBusy === "all" ? <Loader2 className="animate-spin" /> : <Download />} Download all
                </Button>
              )}
              {record.webViewLink && (
                <Button asChild variant="pill" className="h-9 px-4">
                  <a href={record.webViewLink} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open in Drive</a>
                </Button>
              )}
            </div>

            {q.isLoading ? (
              <div className="grid place-items-center py-10"><Loader2 className="animate-spin text-muted-foreground" /></div>
            ) : !items.length ? (
              <p className="rounded-2xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">No images or PDFs yet. Use “Edit / add files”.</p>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {items.map((a) => (
                  <li key={a.id} className="overflow-hidden rounded-2xl border border-border bg-card">
                    <div className="aspect-[4/3] overflow-hidden"><Thumb a={a} /></div>
                    <div className="p-2.5">
                      {renamingId === a.id ? (
                        <div className="flex items-center gap-1">
                          <Input
                            autoFocus
                            value={renameValue}
                            maxLength={120}
                            aria-label="File name"
                            className="h-8 min-w-0 flex-1 px-2 text-xs"
                            disabled={dlBusy === `r${a.id}`}
                            onChange={(e) => setRenameValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                saveRename(a);
                              } else if (e.key === "Escape") {
                                e.stopPropagation();
                                setRenamingId(null);
                              }
                            }}
                          />
                          <span className="shrink-0 text-[11px] text-muted-foreground">{splitFileName(a.name)[1]}</span>
                          <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 rounded-full" aria-label="Save name" disabled={dlBusy === `r${a.id}`} onClick={() => saveRename(a)}>
                            {dlBusy === `r${a.id}` ? <Loader2 className="animate-spin" /> : <Check />}
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0 rounded-full" aria-label="Cancel rename" onClick={() => setRenamingId(null)}>
                            <X />
                          </Button>
                        </div>
                      ) : (
                        <p className="truncate text-xs font-semibold" title={a.name}>{a.name}</p>
                      )}
                      <p className="text-[11px] text-muted-foreground">{formatBytes(a.size)}</p>
                      <div className="mt-2 flex gap-1">
                        <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full" aria-label={`Download ${a.name}`} disabled={dlBusy === a.id} onClick={() => guard(a.id, () => downloadAttachment(a), "Download failed.")}>
                          {dlBusy === a.id ? <Loader2 className="animate-spin" /> : <Download />}
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full" aria-label={`Rename ${a.name}`} onClick={() => startRename(a)}>
                          <Pencil />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full" aria-label={`Share ${a.name}`} onClick={() => onShare({ id: a.id, title: a.name, kind: "file" })}>
                          <Share2 />
                        </Button>
                        <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full text-destructive hover:text-destructive" aria-label={`Delete ${a.name}`} disabled={dlBusy === `d${a.id}`} onClick={() => {
                          if (!window.confirm(`Move “${a.name}” to the Drive bin?`)) return;
                          guard(`d${a.id}`, async () => {
                            await deleteAttachment(a.id);
                            await qc.invalidateQueries({ queryKey: ["drive-attachments", record.id] });
                            toast.success("File removed");
                          }, "Couldn't delete the file.");
                        }}>
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <DialogFooter className="sm:justify-between">
              {confirmRecord ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm">Delete this record and its files?</span>
                  <Button variant="destructive" className="h-9 rounded-full px-4" disabled={deleting} onClick={async () => {
                    setDeleting(true);
                    try {
                      await deleteRecord(record.id);
                      await qc.invalidateQueries({ queryKey: ["drive-records"] });
                      toast.success("Record moved to the Drive bin");
                      onClose();
                    } catch (e) {
                      onError(e, "Couldn't delete the record.");
                    } finally {
                      setDeleting(false);
                    }
                  }}>
                    {deleting && <Loader2 className="animate-spin" />} Yes, delete
                  </Button>
                  <Button variant="ghost" className="h-9 rounded-full" onClick={() => setConfirmRecord(false)}>Keep</Button>
                </div>
              ) : (
                <Button variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmRecord(true)}><Trash2 /> Delete record</Button>
              )}
              <Button variant="pill" onClick={onClose}>Close</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
