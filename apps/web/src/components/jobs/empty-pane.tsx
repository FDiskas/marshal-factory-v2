import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** devl's empty state: an icon tile, a title, one line, and an optional action. */
export function EmptyPane({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: ReactNode }) {
  return (
    <div className="flex h-full w-full flex-1 flex-col items-center justify-center px-6 py-16 text-center">
      <span className="flex size-10 items-center justify-center rounded-xl border bg-card text-muted-foreground shadow-xs/5">
        <Icon className="size-5" />
      </span>
      <p className="mt-4 font-medium">{title}</p>
      <p className="mt-1 max-w-xs text-pretty text-muted-foreground text-xs">{body}</p>
      {action && <div className="mt-4 flex gap-2">{action}</div>}
    </div>
  );
}
