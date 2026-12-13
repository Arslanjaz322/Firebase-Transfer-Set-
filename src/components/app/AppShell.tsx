import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { FileText, FolderOpen, History, House, LayoutDashboard, Plus, UserRound } from "lucide-react";

import { BrandMark } from "@/components/app/BrandMark";
import { LegalLinks } from "@/components/app/LegalLinks";
import { UserMenu } from "@/components/app/UserMenu";
import { Button } from "@/components/ui/button";

const NAV = [
  { to: "/", label: "Home", icon: House },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/files", label: "My files", icon: FileText },
  { to: "/records", label: "Records", icon: FolderOpen },
  { to: "/activity", label: "Activity", icon: History },
  { to: "/profile", label: "Profile", icon: UserRound },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh bg-background bg-paper">
      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <BrandMark />
          <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
            {NAV.map(({ to, label }) => (
              <Link
                key={to}
                to={to}
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                activeOptions={{ exact: true }}
                activeProps={{ className: "bg-secondary !text-foreground" }}
              >
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Button asChild variant="ink" className="h-9 px-4">
              <Link to="/tool" search={{ new: true }}>
                <Plus /> <span className="hidden sm:inline">New document</span>
                <span className="sm:hidden">New</span>
              </Link>
            </Button>
            <UserMenu />
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 md:hidden" aria-label="Main">
          {NAV.map(({ to, label, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-muted-foreground"
              activeOptions={{ exact: true }}
                activeProps={{ className: "bg-secondary !text-foreground" }}
            >
              <Icon className="size-4" /> {label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>
      <footer className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 pb-8 text-xs text-muted-foreground sm:flex-row sm:px-6">
        <span>© {new Date().getFullYear()} Transfer Set</span>
        <LegalLinks />
      </footer>
    </div>
  );
}

export function PageHeading({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="animate-rise">
        {eyebrow && <p className="mb-2 text-xs font-semibold tracking-[0.14em] text-brand uppercase">{eyebrow}</p>}
        <h1 className="font-display text-4xl leading-tight sm:text-5xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}
