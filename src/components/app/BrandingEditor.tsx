import { useRef, useState } from "react";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ImagePlus, Loader2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { LOGO_MAX_CHARS, LOGO_MAX_PX, logoSrc } from "@/lib/branding";
import { saveBranding } from "@/lib/branding.functions";

const root = getRouteApi("__root__");
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** Draws the picked image onto a small canvas so the stored logo stays light (PNG keeps transparency). */
async function shrinkToDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file could not be read as an image."));
      el.src = objectUrl;
    });
    const w0 = img.naturalWidth || LOGO_MAX_PX;
    const h0 = img.naturalHeight || LOGO_MAX_PX;
    const longest = Math.max(w0, h0);
    // Large pictures shrink; small vector (SVG) logos are drawn at full size so they stay sharp.
    const scale = file.type === "image/svg+xml" ? LOGO_MAX_PX / longest : Math.min(1, LOGO_MAX_PX / longest);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser could not process the image.");
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    let out = canvas.toDataURL("image/png");
    if (out.length > LOGO_MAX_CHARS) {
      const webp = canvas.toDataURL("image/webp", 0.85);
      if (webp.startsWith("data:image/webp")) out = webp;
    }
    if (out.length > LOGO_MAX_CHARS) throw new Error("That image is too detailed. Try a simpler logo.");
    return out;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Owner panel → Logo: upload, preview, save or remove the site logo. */
export function BrandingEditor() {
  const router = useRouter();
  const save = useServerFn(saveBranding);
  const { logoVersion } = root.useLoaderData();
  const current = logoSrc(logoVersion);
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState<"" | "save" | "remove" | "read">("");

  async function onPick(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) {
      toast.error("Please choose a PNG, JPG, WebP or SVG image.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("That file is too large. Please use an image under 10 MB.");
      return;
    }
    setBusy("read");
    try {
      setPending(await shrinkToDataUrl(file));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read that image.");
    } finally {
      setBusy("");
      if (input.current) input.current.value = "";
    }
  }

  async function apply(logo: string | null) {
    setBusy(logo ? "save" : "remove");
    try {
      await save({ data: { logo } });
      setPending(null);
      await router.invalidate();
      toast.success(logo ? "Logo saved. It now shows across the website." : "Logo removed. The default icon is back.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not save the logo.");
    } finally {
      setBusy("");
    }
  }

  const shown = pending ?? current;

  return (
    <section className="overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
        <ImagePlus className="size-5 text-brand" />
        <div className="min-w-0 flex-1">
          <h2 className="font-semibold">Website logo</h2>
          <p className="text-xs text-muted-foreground">Shown in the header of every page and as the browser tab icon. PNG, JPG, WebP or SVG.</p>
        </div>
      </div>

      <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-[auto_1fr] md:items-center">
        <div className="grid size-40 place-items-center rounded-2xl border border-dashed border-border bg-secondary/50">
          {shown ? (
            <img src={shown} alt="Logo preview" className="max-h-32 max-w-32 object-contain" />
          ) : (
            <span className="px-4 text-center text-xs text-muted-foreground">No logo yet. The default icon is used.</span>
          )}
        </div>

        <div className="grid gap-3">
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="sr-only"
            id="logo-file"
            onChange={(e) => void onPick(e.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="pill" className="h-10 px-5" disabled={busy !== ""} onClick={() => input.current?.click()}>
              {busy === "read" ? <Loader2 className="animate-spin" /> : <ImagePlus />} Choose image
            </Button>
            <Button type="button" variant="ink" className="h-10 px-5" disabled={!pending || busy !== ""} onClick={() => void apply(pending)}>
              {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save logo
            </Button>
            {current && !pending && (
              <Button type="button" variant="pill" className="h-10 px-5" disabled={busy !== ""} onClick={() => void apply(null)}>
                {busy === "remove" ? <Loader2 className="animate-spin" /> : <Trash2 />} Remove logo
              </Button>
            )}
            {pending && (
              <Button type="button" variant="pill" className="h-10 px-5" disabled={busy !== ""} onClick={() => setPending(null)}>
                Cancel
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Tip: a square logo with a transparent background looks best. Large images are shrunk automatically to {LOGO_MAX_PX}px.
          </p>
        </div>
      </div>
    </section>
  );
}
