import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, FolderOpen, History, House, LayoutDashboard, LogOut, ScrollText, ShieldCheck, UserRound } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { avatarUrl, displayName, signOut, useAuth } from "@/lib/auth";

export function UserAvatar({ size = "size-9" }: { size?: string }) {
  const { user } = useAuth();
  const name = displayName(user);
  return (
    <Avatar className={size}>
      <AvatarImage src={avatarUrl(user)} alt="" referrerPolicy="no-referrer" />
      <AvatarFallback className="bg-brand-soft text-sm font-semibold text-accent-foreground">
        {name.slice(0, 1).toUpperCase()}
      </AvatarFallback>
    </Avatar>
  );
}

export function UserMenu() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full outline-none ring-ring focus-visible:ring-2" aria-label="Account menu">
        <UserAvatar />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-semibold">{displayName(user)}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/"><House /> Home</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/dashboard"><LayoutDashboard /> Dashboard</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/files"><FileText /> My files</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/records"><FolderOpen /> Records</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/activity"><History /> Activity</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/profile"><UserRound /> My profile</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/privacy"><ShieldCheck /> Privacy Policy</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/terms"><ScrollText /> Terms of Service</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await signOut(queryClient);
            navigate({ to: "/", replace: true });
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
