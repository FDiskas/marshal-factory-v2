"use client";

import { jobPath } from "@factory/core";
import { Maximize2Icon, XIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { JobDetail } from "@/components/job/job-detail";
import type { JobTab } from "@/components/job/job-tab";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { JobView } from "../../live/timeline";
import { useJobFeed } from "../../live/use-job-feed";

/** The job's own live feed, as on its page. The tab stays in the panel: the URL keeps only which job is open. */
export function JobPanelFeed({ job, initial, readAt }: { job: string; initial: JobView; readAt: number }) {
  const { view, status, lastInitialKey, loadOlder } = useJobFeed(job, initial);
  const [tab, setTab] = useState<JobTab>("timeline");
  return <JobDetail job={job} view={view} status={status} lastInitialKey={lastInitialKey} loadOlder={loadOlder} tab={tab} onTab={setTab} readAt={readAt} />;
}

const DESKTOP = "(min-width: 48rem)";

function subscribeDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** The server renders the side panel; a narrow screen swaps it for a sheet once the client knows its width. */
export function useDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP).matches,
    () => true,
  );
}

interface PanelProps {
  job: string;
  jobKey: string | null;
  /** The server's render of `job`, or null while the URL is still catching up with a click. */
  content: ReactNode;
  pending: boolean;
  onClose: () => void;
}

function Toolbar({ job, jobKey, onClose, sheet }: Pick<PanelProps, "job" | "jobKey" | "onClose"> & { sheet: boolean }) {
  return (
    <div className="flex h-10 shrink-0 items-center gap-1 border-b ps-4 pe-2">
      {sheet ? <SheetTitle className="font-mono text-xs font-normal text-muted-foreground">{jobKey ?? "Job"}</SheetTitle> : <span className="font-mono text-xs text-muted-foreground">{jobKey ?? "Job"}</span>}
      <Button variant="ghost" size="sm" className="ms-auto" render={<Link href={jobPath(job)} />}>
        <Maximize2Icon aria-hidden />
        Full screen
        {sheet ? null : <Kbd className="ms-1">F</Kbd>}
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Close panel" title="Close (Esc)" onClick={onClose}>
        <XIcon aria-hidden />
      </Button>
    </div>
  );
}

function Body({ content, pending }: Pick<PanelProps, "content" | "pending">) {
  return (
    <div aria-busy={pending || content === null} className={cn("min-h-0 flex-1 overflow-y-auto overscroll-y-contain p-4 transition-opacity duration-150 [scrollbar-width:thin]", pending && content !== null && "opacity-60")}>
      {content ?? (
        <div className="flex h-24 items-center justify-center text-muted-foreground">
          <Spinner className="size-4" />
        </div>
      )}
    </div>
  );
}

export function JobPanel({ job, jobKey, content, pending, onClose }: PanelProps) {
  const desktop = useDesktop();
  if (!desktop) {
    return (
      <Sheet open onOpenChange={(open) => (open ? undefined : onClose())}>
        <SheetPopup side="right" showCloseButton={false} className="w-full max-w-xl">
          <Toolbar job={job} jobKey={jobKey} onClose={onClose} sheet />
          <Body content={content} pending={pending} />
        </SheetPopup>
      </Sheet>
    );
  }
  return (
    <aside aria-label="Job" data-panel={job} className="flex min-h-0 min-w-0 flex-col border-s bg-background">
      <Toolbar job={job} jobKey={jobKey} onClose={onClose} sheet={false} />
      <Body content={content} pending={pending} />
    </aside>
  );
}
