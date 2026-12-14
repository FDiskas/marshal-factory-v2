import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type { SetupNudge } from "./home-model";

/** One quiet line under the greeting while setup is unfinished, so Home keeps the composer as its one focus. */
export function SetupNudgeLink({ nudge }: { nudge: SetupNudge }) {
  return (
    <Link
      href={nudge.href}
      data-setup-nudge={nudge.href}
      className="-mt-3 mb-6 inline-flex h-7 min-w-0 max-w-full items-center gap-2 self-center rounded-full border bg-background ps-2.5 pe-2 text-muted-foreground text-xs outline-none transition-[background-color,border-color,color,scale] duration-150 ease-out hover:border-input hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-primary" />
      <span className="shrink-0 tabular-nums">
        Setup {nudge.done}/{nudge.total}
      </span>
      <span className="truncate text-foreground">Next: {nudge.title}</span>
      <ChevronRightIcon aria-hidden className="size-3 shrink-0" />
    </Link>
  );
}
