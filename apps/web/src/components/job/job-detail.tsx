"use client";

import { HARNESS_FROM_TEXT, harnessLine, isAfter, isTerminalTurn, JOB_START, jobActions, parseCursor } from "@factory/core";
import { ChevronUpIcon, GitPullRequestIcon } from "lucide-react";
import { useTransition } from "react";
import { JobControls, StopButton } from "@/app/(dashboard)/jobs/[id]/controls";
import { TimelineRow } from "@/app/(dashboard)/jobs/[id]/timeline-row";
import { JobActivity } from "@/components/activity/job-activity";
import { AsciiLoader } from "@/components/ascii/ascii-loader";
import { useMe } from "@/components/me";
import { Spend } from "@/components/spend";
import { StageBadge } from "@/components/stage-badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { WaitingForSlot } from "@/components/waiting-for-slot";
import { cn } from "@/lib/utils";
import { CREDENTIAL_TEXT, outcomeText, STATE_TEXT } from "../../live/format";
import { actsOf, driverOfView, jobComputeSeconds, jobModel, type JobView, latestTurn, type MessageRoute, messageRoute, stopOf, type TurnSummary } from "../../live/timeline";
import type { FeedStatus } from "../../live/use-event-source";
import { useNow } from "../../live/use-now";
import { Attempts } from "./attempts";
import { ChecksPanel } from "./checks";
import { CommandBox } from "./command-box";
import { DetailRow } from "./detail-row";
import { DriverBar } from "./driver-bar";
import type { JobTab } from "./job-tab";
import { controlsApply, focusOf, NextAction } from "./next-action";
import { StageStepper } from "./stage-stepper";
import type { ReviewHeading } from "./review/review-header";
import { JobTabs } from "./tabs";

const STATUS_TEXT: Record<FeedStatus, string> = { connecting: "Connecting", live: "Live", reconnecting: "Reconnecting", signed_out: "Signed out" };

function TurnStatus({ turn, repo }: { turn: TurnSummary | null; repo: string | null }) {
  if (!turn) return null;
  const live = !isTerminalTurn(turn.state);
  return (
    <span className={cn("flex items-center gap-1.5", turn.state === "failed" && "text-destructive-foreground")}>
      {live ? <Spinner className="size-3" /> : null}
      Turn {turn.n} {STATE_TEXT[turn.state].toLowerCase()}
      {turn.outcome && turn.outcome !== "done" ? <span className="text-muted-foreground">({outcomeText(turn.outcome, repo)})</span> : null}
    </span>
  );
}

function Connection({ status }: { status: FeedStatus }) {
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
      <span className={cn("size-1.5 rounded-full transition-colors", status === "live" ? "bg-success" : "bg-muted-foreground/40")} />
      {STATUS_TEXT[status]}
    </span>
  );
}

function JobHeader({ job, view, status, readAt }: { job: string; view: JobView; status: FeedStatus; readAt: number }) {
  const turn = latestTurn(view);
  const now = useNow() ?? readAt;
  const total = jobModel(view);
  const can = jobActions(actsOf(view), useMe());
  const free = driverOfView(view) === null;
  return (
    <header className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 @lg:flex-row @lg:items-start">
        <h1 className="min-w-0 flex-1 text-lg font-semibold tracking-tight text-balance break-words">{view.title}</h1>
        <div className="flex shrink-0 flex-wrap items-start gap-2">
          {free ? <DriverBar job={job} view={view} /> : null}
          {can.stop === true ? <StopButton job={job} /> : null}
        </div>
      </div>
      <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground [&>*+*]:before:me-2 [&>*+*]:before:text-muted-foreground/50 [&>*+*]:before:content-['·']">
        <span className="flex items-center">
          <StageBadge stage={view.stage} />
        </span>
        <span className="tabular-nums">Attempt {view.attempt}</span>
        {!turn && view.stage === "queued" ? <WaitingForSlot /> : turn ? <TurnStatus turn={turn} repo={view.repo} /> : null}
        <span className="text-foreground" data-credential={turn?.credential ?? undefined}>
          {harnessLine(view.harness)}
          {view.harnessFrom ? ` · ${HARNESS_FROM_TEXT[view.harnessFrom]}` : null}
          {turn?.credential ? ` · ${CREDENTIAL_TEXT[turn.credential]}` : null}
        </span>
        <Spend model={total} computeSeconds={jobComputeSeconds(view, now)} suffix={view.attempt > 1 && total.usd !== null ? " in total" : undefined} />
        {view.repo ? <span className="min-w-0 truncate font-mono">{view.repo}</span> : null}
        {view.pr ? (
          <a href={view.pr.url} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
            <GitPullRequestIcon aria-hidden className="size-3.5" />
            PR #{view.pr.number}
          </a>
        ) : null}
        <span className="ms-auto before:content-none!">
          <Connection status={status} />
        </span>
      </p>
      <div className="min-w-0 overflow-hidden">
        <StageStepper stage={view.stage} items={view.items} />
      </div>
    </header>
  );
}

/** The Diff tab's header: the job's title, PR and checks, the stage and turn, the repository, and the job's own Take over and Stop. */
function useDiffHeading(job: string, view: JobView): ReviewHeading {
  const can = jobActions(actsOf(view), useMe());
  const turn = latestTurn(view);
  return {
    title: view.title,
    pr: view.pr,
    checks: view.checks,
    meta: (
      <>
        <StageBadge stage={view.stage} />
        {turn ? <TurnStatus turn={turn} repo={view.repo} /> : null}
        {view.repo ? <span className="min-w-0 truncate rounded-md bg-muted px-1.5 py-0.5 font-mono text-foreground">{view.repo}</span> : null}
      </>
    ),
    actions: (
      <>
        {driverOfView(view) === null ? <DriverBar job={job} view={view} /> : null}
        {can.stop === true ? <StopButton job={job} /> : null}
      </>
    ),
  };
}

const MESSAGE_SUMMARY: Record<MessageRoute, string> = { steer: "Steer the running turn", continue: "Start a new turn", send_back: "Send back to Implementing" };

/** Everything below the focus, one hairline row each, closed until opened. */
function Details({ job, view, readAt }: { job: string; view: JobView; readAt: number }) {
  const can = jobActions(actsOf(view), useMe());
  const focus = focusOf(view, can);
  const prompt = view.prompt && view.prompt !== view.title ? view.prompt : null;
  const message = (focus === "merge" || focus === "pr_failed") && controlsApply(view, can);
  if (!prompt && !view.checks && view.earlier.length === 0 && !message) return null;
  const route = messageRoute(view);
  return (
    <div className="flex flex-col divide-y overflow-hidden rounded-lg border">
      {prompt ? (
        <DetailRow label="Prompt" summary={<span className="truncate">{prompt.split("\n", 1)[0]}</span>}>
          <p className="whitespace-pre-wrap break-words text-muted-foreground">{prompt}</p>
        </DetailRow>
      ) : null}
      <ChecksPanel checks={view.checks} />
      <Attempts view={view} readAt={readAt} />
      {message ? (
        <DetailRow label="Message the agent" summary={route ? MESSAGE_SUMMARY[route] : "Interrupt the turn"}>
          <JobControls job={job} view={view} />
        </DetailRow>
      ) : null}
    </div>
  );
}

function ShowEarlier({ loadOlder }: { loadOlder: () => Promise<void> }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button type="button" variant="ghost" size="sm" disabled={pending} className="press self-center" onClick={() => startTransition(loadOlder)}>
      {pending ? <Spinner /> : <ChevronUpIcon />}
      Show earlier
    </Button>
  );
}

const WORKING_TEXT = { pending: "Starting the sandbox", running: "Agent working" } as const;

function workingText(view: JobView, status: FeedStatus): string | null {
  const state = latestTurn(view)?.state;
  if (status !== "live" || stopOf(view) !== null) return null;
  return state === "pending" || state === "running" ? WORKING_TEXT[state] : null;
}

function Working({ view, status }: { view: JobView; status: FeedStatus }) {
  const text = workingText(view, status);
  return <div role="status" className="empty:absolute">{text ? <AsciiLoader label={text} className="ps-6.5 pt-1.5" /> : null}</div>;
}

const arrivedLive = (key: string, lastInitialKey: string | null) => lastInitialKey !== null && isAfter(parseCursor(key) ?? JOB_START, parseCursor(lastInitialKey) ?? JOB_START);

export interface JobDetailProps {
  job: string;
  view: JobView;
  status: FeedStatus;
  lastInitialKey: string | null;
  loadOlder: () => Promise<void>;
  tab: JobTab;
  onTab: (tab: JobTab) => void;
  readAt: number;
}

/** A job's header, its one next action, its details and its tabs. On the Diff tab the review takes the whole width and brings its own header. It sizes to its container, so a page or a side panel can hold it. */
export function JobDetail({ job, view, status, lastInitialKey, loadOlder, tab, onTab, readAt }: JobDetailProps) {
  const diffHeading = useDiffHeading(job, view);
  return (
    <div className={cn("@container flex min-w-0 flex-col", tab === "diff" ? null : "gap-4")}>
      {tab === "diff" ? null : (
        <>
          <JobHeader job={job} view={view} status={status} readAt={readAt} />
          <NextAction job={job} view={view} />
          <Details job={job} view={view} readAt={readAt} />
        </>
      )}
      <JobTabs
        diffHeading={diffHeading}
        job={job}
        view={view}
        tab={tab}
        onTab={onTab}
        timeline={
          <>
            {view.hasOlder ? <ShowEarlier loadOlder={loadOlder} /> : null}
            <ol className="flex flex-col" aria-label="Timeline" data-events={view.events}>
              {view.items.map((item) => (
                <li key={item.key} data-key={item.key} className={arrivedLive(item.key, lastInitialKey) ? "timeline-enter" : undefined}>
                  <TimelineRow item={item} job={job} />
                </li>
              ))}
            </ol>
            <Working view={view} status={status} />
          </>
        }
        command={<CommandBox job={job} view={view} />}
        activity={<JobActivity activity={view.activity} />}
      />
    </div>
  );
}
