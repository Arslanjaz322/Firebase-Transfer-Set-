import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowRight, Cloud, FileSignature, LayoutDashboard, LogIn, Printer, ShieldCheck, UserRound } from "lucide-react";

import { LegalLinks } from "@/components/app/LegalLinks";
import { BrandMark } from "@/components/app/BrandMark";
import { UserAvatar } from "@/components/app/UserMenu";
import { displayName, useAuth } from "@/lib/auth";
import { homeContentQuery } from "@/lib/home.functions";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Transfer Set — Property transfer documents, ready to print" },
      {
        name: "description",
        content: "Start as a guest or sign in with Google or email to save and reopen your property documents from any device.",
      },
      { property: "og:title", content: "Transfer Set — Property transfer documents" },
      {
        property: "og:description",
        content: "Start as a guest or sign in with Google or email to save and reopen your property documents from any device.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(homeContentQuery()),
  component: Welcome,
});

function Welcome() {
  const { user, loading } = useAuth();
  const { data: c } = useSuspenseQuery(homeContentQuery());

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-paper" aria-hidden="true" />
      <div className="relative mx-auto flex min-h-dvh max-w-6xl flex-col px-5 sm:px-8">
        <header className="flex h-20 items-center justify-between">
          <BrandMark />
          <span className="hidden items-center gap-2 text-xs text-muted-foreground sm:inline-flex">
            <ShieldCheck className="size-4 text-brand" /> {c.topNote}
          </span>
        </header>

        <main className="grid flex-1 items-center gap-12 py-8 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <section className="animate-rise">
            <p className="mb-4 text-xs font-semibold tracking-[0.16em] text-brand uppercase">{c.eyebrow}</p>
            <h1 className="font-display text-5xl leading-[1.02] sm:text-6xl lg:text-7xl">
              {c.headline} <em className="text-brand">{c.headlineAccent}</em>
            </h1>
            <p className="mt-6 max-w-md text-base text-muted-foreground sm:text-lg">
              {c.intro}
            </p>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-foreground/80">
              <li className="inline-flex items-center gap-2"><FileSignature className="size-4 text-brand" /> {c.feature1}</li>
              <li className="inline-flex items-center gap-2"><Printer className="size-4 text-brand" /> {c.feature2}</li>
              <li className="inline-flex items-center gap-2"><Cloud className="size-4 text-brand" /> {c.feature3}</li>
            </ul>
          </section>

          <section className="grid gap-4 [animation-delay:120ms] animate-rise" aria-label="How would you like to continue?">
            <h2 className="text-sm font-semibold text-muted-foreground">{c.chooseTitle}</h2>

            <Link
              to="/tool"
              className="group relative flex items-start gap-4 rounded-3xl border border-border bg-card p-6 shadow-card transition-all hover:-translate-y-0.5 hover:border-foreground/25"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-secondary">
                <UserRound className="size-5" />
              </span>
              <span className="flex-1">
                <span className="flex items-center gap-2 text-lg font-semibold">
                  {c.guestTitle}
                  <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-muted-foreground">{c.guestBadge}</span>
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {c.guestText}
                </span>
              </span>
              <ArrowRight className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-foreground" />
            </Link>

            {user ? (
              <Link
                to="/dashboard"
                className="group relative flex items-start gap-4 rounded-3xl bg-ink p-6 text-primary-foreground shadow-sheet transition-all hover:-translate-y-0.5"
              >
                <UserAvatar size="size-12" />
                <span className="flex-1">
                  <span className="block text-lg font-semibold">Continue as {displayName(user)}</span>
                  <span className="mt-1 block text-sm text-primary-foreground/70">
                    Open your dashboard, saved files and history.
                  </span>
                </span>
                <LayoutDashboard className="mt-1 size-5 shrink-0 opacity-80" />
              </Link>
            ) : (
              <Link
                to="/auth"
                aria-disabled={loading}
                className="group relative flex items-start gap-4 rounded-3xl bg-ink p-6 text-primary-foreground shadow-sheet transition-all hover:-translate-y-0.5"
              >
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-foreground/10">
                  <LogIn className="size-5" />
                </span>
                <span className="flex-1">
                  <span className="flex items-center gap-2 text-lg font-semibold">
                    {c.loginTitle}
                    <span className="rounded-full bg-primary-foreground/20 px-2 py-0.5 text-[11px] font-medium text-primary-foreground">{c.loginBadge}</span>
                  </span>
                  <span className="mt-1 block text-sm text-primary-foreground/70">
                    {c.loginText}
                  </span>
                </span>
                <ArrowRight className="mt-1 size-5 shrink-0 opacity-80 transition-transform group-hover:translate-x-1" />
              </Link>
            )}

            <p className="px-2 text-xs text-muted-foreground">
              {c.privacyNote}
            </p>
          </section>
        </main>

        <footer className="flex h-16 items-center justify-between text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} {c.footer}</span>
          <LegalLinks />
        </footer>
      </div>
    </div>
  );
}
