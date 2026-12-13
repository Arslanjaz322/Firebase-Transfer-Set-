import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { BrandMark } from "@/components/app/BrandMark";
import { LegalLinks } from "@/components/app/LegalLinks";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";

export const LEGAL_UPDATED = "24 November 2026";

/** Shared layout for /privacy and /terms. Public: works for guests and signed-in users. */
export function LegalPage({ eyebrow, title, intro, children }: { eyebrow: string; title: string; intro: string; children: ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="min-h-dvh bg-background bg-paper">
      <header className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-5">
        <BrandMark />
        <Button asChild variant="ghost" size="sm" className="rounded-full">
          <Link to={user ? "/profile" : "/"}>
            <ArrowLeft /> {user ? "My profile" : "Home"}
          </Link>
        </Button>
      </header>
      <main className="mx-auto max-w-3xl px-5 pt-8 pb-16">
        <article className="animate-rise rounded-3xl border border-border bg-card p-6 shadow-card sm:p-10">
          <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-brand uppercase">{eyebrow}</p>
          <h1 className="font-display text-4xl leading-tight sm:text-5xl">{title}</h1>
          <p className="mt-3 text-sm text-muted-foreground">Last updated: {LEGAL_UPDATED}</p>
          <p className="mt-6 text-base text-foreground/80">{intro}</p>
          <div className="mt-8 space-y-8">{children}</div>
        </article>
        <LegalLinks className="mt-8 justify-center" />
      </main>
    </div>
  );
}

export function LegalSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-foreground/80 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">{children}</div>
    </section>
  );
}
