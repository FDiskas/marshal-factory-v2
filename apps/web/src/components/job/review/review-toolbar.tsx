import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import type { ChecksView } from "../../../live/timeline";
import { ChecksPill } from "../checks";
import type { PrLink } from "../lens-view";

/** What the review header says about the job: its title and PR, a meta line, its recipe checks and the job's own actions. */
export interface ReviewHeading {
  title: string | null;
  pr: PrLink | null;
  meta: ReactNode;
  checks: ChecksView | null;
  actions: ReactNode;
}

/**
 * Where the header renders. The job page passes an element above its tab bar, so the tab bar stays one mounted
 * instance across tabs and keeps keyboard focus; null while that element is still mounting. Left out, it renders in place.
 */
export type HeaderSlot = HTMLElement | null | undefined;

/** devl's review header mapped onto a job. `review` is the Review button, last on the right. */
export function ReviewHeader({ heading, base, review, slot }: { heading: ReviewHeading; base?: string; review?: ReactNode; slot?: HeaderSlot }) {
  const header = (
    <header className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 pt-4 pb-3 @3xl:px-5">
      <div className="min-w-0 flex-[1_1_18rem]">
        <h1 className="font-heading text-lg leading-snug font-semibold tracking-tight text-balance break-words">
          {heading.title ?? "Job"}{" "}
          {heading.pr ? (
            <a href={heading.pr.url} target="_blank" rel="noreferrer" className="font-normal text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              #{heading.pr.number}
            </a>
          ) : null}
        </h1>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-muted-foreground">
          {heading.meta}
          {base ? (
            <span className="flex items-center gap-1 font-mono">
              <span className="font-sans">against</span>
              <span className="rounded-md bg-muted px-1.5 py-0.5 text-foreground">{base.slice(0, 7)}</span>
            </span>
          ) : null}
        </div>
      </div>
      <div className="ms-auto flex shrink-0 flex-wrap items-center justify-end gap-2">
        {heading.checks ? <ChecksPill checks={heading.checks} className="hidden @2xl:flex" /> : null}
        {heading.actions}
        {review}
      </div>
    </header>
  );
  if (slot === undefined) return header;
  return slot ? createPortal(header, slot) : null;
}

/** The sticky `Files changed` bar under the header. It sticks below the page's own sticky header, which `--review-top` measures. */
export function ReviewToolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("sticky top-[var(--review-top,0px)] z-20 flex h-11 shrink-0 items-center gap-2 border-b bg-background px-3 @3xl:px-4", className)}>{children}</div>;
}
