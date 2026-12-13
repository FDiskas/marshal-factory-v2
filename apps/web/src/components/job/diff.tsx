"use client";

import { jobActions } from "@factory/core";
import type { DiffView } from "@factory/driver/lens";
import { FileDiffIcon } from "lucide-react";
import { useMe } from "@/components/me";
import { cn } from "@/lib/utils";
import { lensUrl, useLensRead, useRefresh } from "../../lens/client";
import { actsOf, type JobView } from "../../live/timeline";
import { isLoading, LensSkeleton, ProblemNotice, ReadAt, RefreshButton, onScreen } from "./lens-view";
import { CodeReview } from "./review/code-review";
import { reviewOfferOf } from "./review/offer";

function Summary({ view }: { view: DiffView }) {
  return (
    <span className="text-xs text-muted-foreground">
      Against base <span className="font-mono">{view.base.slice(0, 7)}</span>
    </span>
  );
}

export function DiffTab({ job, view }: { job: string; view: JobView }) {
  const [presses, refresh] = useRefresh();
  const read = useLensRead<DiffView>(lensUrl(job, { kind: "diff" }), presses);
  const answer = onScreen(read);
  const loading = isLoading(read);
  const offer = reviewOfferOf(view, jobActions(actsOf(view), useMe()));
  const tools = (
    <>
      <ReadAt answer={answer} />
      {answer?.ok === false ? null : <RefreshButton loading={loading} onRefresh={refresh} />}
    </>
  );
  if (answer?.ok && (answer.value.files.length > 0 || answer.value.omitted > 0)) {
    return <CodeReview key={`${job}@${answer.value.base}`} job={job} diff={answer.value} offer={offer} tools={tools} className={cn(loading && "opacity-60 transition-opacity")} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        {answer?.ok ? <Summary view={answer.value} /> : <span className="text-xs text-muted-foreground">The work tree against the attempt&apos;s base</span>}
        <span className="ml-auto flex items-center gap-3">{tools}</span>
      </div>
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
  );
}
