import { Link } from "@tanstack/react-router";

import { cn } from "@/lib/utils";

/** Privacy + Terms links, reused in footers, the sign-in page and the profile. */
export function LegalLinks({ className }: { className?: string }) {
  return (
    <nav className={cn("flex items-center gap-4 text-xs text-muted-foreground", className)} aria-label="Legal">
      <Link to="/privacy" className="hover:text-foreground hover:underline">Privacy Policy</Link>
      <Link to="/terms" className="hover:text-foreground hover:underline">Terms of Service</Link>
    </nav>
  );
}
