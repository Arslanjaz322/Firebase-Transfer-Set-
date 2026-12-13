import { getRouteApi, Link } from "@tanstack/react-router";

import { logoSrc } from "@/lib/branding";
import { cn } from "@/lib/utils";

const root = getRouteApi("__root__");

/** Site name + logo. The logo is the image the owner uploads in /admin → Logo; until then the built-in icon shows. */
export function BrandMark({ className, compact }: { className?: string; compact?: boolean }) {
  const { logoVersion } = root.useLoaderData();
  const logo = logoSrc(logoVersion);

  return (
    <Link to="/" className={cn("group inline-flex items-center gap-2.5", className)} aria-label="Transfer Set – home">
      {logo ? (
        <img src={logo} alt="" className="h-8 w-auto max-w-32 shrink-0 rounded-lg object-contain" height={32} />
      ) : (
        <span className="relative grid size-8 place-items-center rounded-lg bg-ink text-primary-foreground shadow-ink">
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M6 3h8l4 4v14H6z" strokeLinejoin="round" />
            <path d="M14 3v4h4M9 12h6M9 16h4" strokeLinecap="round" />
          </svg>
          <span className="absolute -right-1 -bottom-1 size-3 rounded-full border-2 border-background bg-brand" />
        </span>
      )}
      {!compact && (
        <span className="leading-none">
          <span className="block text-[15px] font-semibold tracking-tight">Transfer Set</span>
          <span className="block text-[11px] text-muted-foreground">Property documents</span>
        </span>
      )}
    </Link>
  );
}
