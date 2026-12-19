import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { deleteFile, deleteFileSave, renameFile, renameFileSave, validateFileName, type FileSaveSummary, type FileSummary, type SaveKind } from "@/lib/files";

type AnyFile = FileSummary | FileSaveSummary;

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ["files"] });
    qc.invalidateQueries({ queryKey: ["filesaves"] });
    qc.invalidateQueries({ queryKey: ["plan"] });
    qc.invalidateQueries({ queryKey: ["activity"] });
  };
}

export function RenameDialog({ file, kind = "fields", onClose }: { file: AnyFile | null; kind?: SaveKind; onClose: () => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useRefresh();
  useEffect(() => {
    if (file) setName(file.name);
  }, [file]);
  return (
    <Dialog
      open={!!file}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!file) return;
            const err = validateFileName(name);
            if (err) {
              toast.error(err);
              return;
            }
            setBusy(true);
            try {
              await (kind === "files" ? renameFileSave : renameFile)(file.id, name);
              refresh();
              toast.success("File renamed");
              onClose();
            } catch (er) {
              toast.error(er instanceof Error ? er.message : "Couldn't rename the file.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>Rename file</DialogTitle>
          </DialogHeader>
          <Input autoFocus className="my-5 h-11" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} aria-label="File name" />
          <DialogFooter>
            <Button type="button" variant="pill" onClick={onClose}>Cancel</Button>
            <Button type="submit" variant="ink" className="px-5" disabled={busy}>
              {busy && <Loader2 className="animate-spin" />} Rename
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteDialog({ file, kind = "fields", onClose }: { file: AnyFile | null; kind?: SaveKind; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const refresh = useRefresh();
  return (
    <AlertDialog open={!!file} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{file?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the file from your account. It will still appear in your activity history.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={busy}
            onClick={async (e) => {
              e.preventDefault();
              if (!file) return;
              setBusy(true);
              try {
                await (kind === "files" ? deleteFileSave : deleteFile)(file.id);
                refresh();
                toast.success("File deleted");
                onClose();
              } catch (er) {
                toast.error(er instanceof Error ? er.message : "Couldn't delete the file.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <Loader2 className="animate-spin" />} Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
