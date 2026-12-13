import { Link } from "@tanstack/react-router";
import { FilePlus2, PencilLine, Save, Trash2 } from "lucide-react";

import { ACTION_LABEL, type ActivityItem } from "@/lib/files";
import { ago, timeOf } from "@/lib/format";
import { cn } from "@/lib/utils";

const ICON = { created: FilePlus2, saved: Save, renamed: PencilLine, deleted: Trash2 } as const;
const TONE = {
  created: "bg-brand-soft text-accent-foreground",
  saved: "bg-secondary text-foreground",
  renamed: "bg-secondary text-foreground",
  deleted: "bg-destructive/10 text-destructive",
} as const;

export function ActivityRow({ item, exactTime, linkable = true }: { item: ActivityItem; exactTime?: boolean; linkable?: boolean }) {
  const Icon = ICON[item.action];
  const name =
    linkable && item.document_id && item.action !== "deleted" ? (
      <Link to="/tool" search={{ file: item.document_id }} className="font-semibold hover:underline">
        {item.document_name}
      </Link>
    ) : (
      <span className="font-semibold">{item.document_name}</span>
    );
  return (
    <li className="flex items-start gap-3 py-3">
      <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", TONE[item.action])}>
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate">
          <span className="text-muted-foreground">{ACTION_LABEL[item.action]} </span>
          {name}
        </p>
        {item.details && <p className="truncate text-xs text-muted-foreground">{item.details}</p>}
      </div>
      <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.created_at}>
        {exactTime ? timeOf(item.created_at) : ago(item.created_at)}
      </time>
    </li>
  );
}
