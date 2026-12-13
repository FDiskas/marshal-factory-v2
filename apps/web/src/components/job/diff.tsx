"use client";

import { jobActions } from "@factory/core";
import type { DiffView } from "@factory/driver/lens";
import { FileDiffIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useMe } from "@/components/me";
import { cn } from "@/lib/utils";
import { lensUrl, useLensRead, useRefresh } from "../../lens/client";
import { actsOf, type JobView } from "../../live/timeline";
import { isLoading, LensSkeleton, ProblemNotice, ReadAt, RefreshButton, onScreen } from "./lens-view";
import { CodeReview } from "./review/code-review";
import { reviewOfferOf } from "./review/offer";
import { ReviewHeader, type ReviewHeading, ReviewToolbar } from "./review/review-header";

interface DiffTabProps {
  job: string;
  view: JobView;
  /** The review header's account of the job. Without one it names the job's title, PR and checks. */
  heading?: ReviewHeading;
  /** The job's tab bar, placed between the header and the Files changed toolbar. */
  nav?: ReactNode;
}

export function DiffTab({ job, view, heading, nav }: DiffTabProps) {
  const [presses, refresh] = useRefresh();
  const read = useLensRead<DiffView>(lensUrl(job, { kind: "diff" }), presses);
  const answer = onScreen(read);
  const loading = isLoading(read);
  const offer = reviewOfferOf(view, jobActions(actsOf(view), useMe()));
  const head = heading ?? { title: view.title, pr: view.pr, meta: null, checks: view.checks, actions: null };
  const tools = (
    <>
      <span className="hidden @3xl:inline">
        <ReadAt answer={answer} />
      </span>
      {answer?.ok === false ? null : <RefreshButton compact loading={loading} onRefresh={refresh} />}
    </>
  );
  if (answer?.ok && (answer.value.files.length > 0 || answer.value.omitted > 0)) {
    return <CodeReview key={`${job}@${answer.value.base}`} job={job} diff={answer.value} offer={offer} heading={head} nav={nav} tools={tools} className={cn(loading && "opacity-60 transition-opacity")} />;
  }
  return (
    <div className="@container flex min-w-0 flex-col text-sm">
      <ReviewHeader heading={head} base={answer?.ok ? answer.value.base : undefined} />
      {nav}
      <ReviewToolbar>
        <span className="font-medium">Files changed</span>
        <span className="hidden truncate text-xs text-muted-foreground @lg:inline">The work tree against the attempt&apos;s base</span>
        <span className="ms-auto flex items-center gap-3">{tools}</span>
      </ReviewToolbar>
      <div className="p-3 @3xl:p-4">
        {answer === null ? (
          <LensSkeleton />
        ) : !answer.ok ? (
          <ProblemNotice refusal={answer.refusal} detail={answer.detail} pr={view.pr} refresh={{ loading, onRefresh: refresh }} />
        ) : (
          <div role="status" className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
            <FileDiffIcon aria-hidden className="size-4 text-muted-foreground" />
            <p className="text-sm font-medium">No changes against the base</p>
            <p className="text-xs text-muted-foreground">The agent has not changed a file yet, or has undone its changes.</p>
          </div>
        )}
      </div>
    </div>
  );
}
