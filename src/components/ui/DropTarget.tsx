import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function DropTarget({ icon: Icon, label, className }: {
  icon: LucideIcon;
  label: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "pointer-events-none absolute flex items-center justify-center rounded-md bg-primary/8 p-2 ring-2 ring-inset ring-primary/70",
        className,
      )}
    >
      <div className="drop-target-label flex items-center gap-1.5 rounded-md border border-border bg-popover px-2.5 py-1.5 text-center text-xs font-medium text-popover-foreground shadow-sm">
        <Icon className="size-4 shrink-0 text-primary" aria-hidden="true" />
        <span>{label}</span>
      </div>
    </div>
  );
}
