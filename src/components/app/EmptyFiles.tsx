import { Link } from "@tanstack/react-router";
import { FileText } from "lucide-react";

import { Button } from "@/components/ui/button";

export function EmptyFiles() {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border px-6 py-12 text-center">
      <span className="grid h-14 w-11 place-items-center rounded-md border border-border bg-background ruled">
        <FileText className="size-5 text-muted-foreground" />
      </span>
      <p className="mt-4 font-semibold">No saved files yet</p>
      <p className="mt-1 max-w-xs text-sm text-muted-foreground">
        Open the tool, fill in the details and press “Save to my files”.
      </p>
      <Button asChild variant="ink" className="mt-5 px-5">
        <Link to="/tool" search={{ new: true }}>New document</Link>
      </Button>
    </div>
  );
}
