"use client";

import { type BoardCard, dismissibleItemOf, FAILURE_CAUSES, type FailureCause, INBOX_ACTIONS, type InboxItem, type JobActions, jobActions, MESSAGE_TEXT_MAX, NOTE_MAX } from "@factory/core";
import { PR_FAILURE_HINTS, StoredPrFailure } from "@factory/events";
import { ArrowUpRightIcon, EyeOffIcon, GitPullRequestIcon, RotateCcwIcon, SendIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { type KeyboardEvent, type ReactNode, useActionState, useId, useState } from "react";
import { MergeButton, QuestionCard, RetryRevertButton, StopButton } from "@/app/(dashboard)/jobs/[id]/controls";
import { Who } from "@/components/activity/actor-names";
import { HandBackButton } from "@/components/job/driver-bar";
import { LocalTime } from "@/components/local-time";
import { useMe } from "@/components/me";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { type ControlFormState, controlJob, type DismissState, dismissItem, type RetryJobState, retryJob } from "../../jobs/actions";
import { jobPath } from "@factory/core";
import { NO_TEXT } from "../../jobs/refusals";
import { FAILURE_TEXT, formatElapsed, outcomeText } from "../../live/format";
import type { ListItemProps } from "../kit/use-list-keys";
import { KIND, reasonOf, shortAge, type Tone, TONE_BANNER, TONE_TEXT } from "./inbox-meta";

const isFailureCause = (cause: string | null): cause is FailureCause => (FAILURE_CAUSES as readonly string[]).includes(cause ?? "");

function failedDetail(card: BoardCard): string {
  if (card.attention?.kind === "failed") {
    const { setup } = card.attention;
    if (setup) return `The repository's setup failed: ${setup.step}${setup.exitCode === null ? "" : ` (exit ${setup.exitCode})`}. The job page has the details.`;
    const text = outcomeText(card.attention.outcome, card.repo);
    return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
  }
  if (card.attention?.kind === "closed") return "The PR was closed on GitHub.";
  return isFailureCause(card.stageCause) ? `${FAILURE_TEXT[card.stageCause]}.` : "The job failed.";
}

function explanationOf(item: InboxItem, me: ReturnType<typeof useMe>): { tone: Tone; text: ReactNode } | null {
  const { card } = item;
  const attention = card.attention;
  if (item.kind === "held_idle" && attention?.kind === "taken_over") {
    return {
      tone: "warning",
      text: (
        <>
          Taken over by {attention.by === me.actor ? "you" : <Who actor={attention.by} />}, idle since <LocalTime iso={attention.activeAt.toISOString()} className="tabular-nums" />. The factory starts nothing on its own until the job is handed back.
        </>
      ),
    };
  }
  if (item.kind === "failed") return { tone: "destructive", text: failedDetail(card) };
  if (attention?.kind === "pr_failed") {
    const reason = StoredPrFailure.safeParse(attention.reason);
    return {
      tone: "warning",
      text: (
        <>
          {reason.success ? PR_FAILURE_HINTS[reason.data] : "The PR could not be opened."}{" "}
          <Link href={jobPath(card.id)} className="font-medium text-foreground underline underline-offset-4">
            Retry the PR on the job page
          </Link>
        </>
      ),
    };
  }
  if (attention?.kind === "handover") return { tone: "warning", text: attention.reason };
  if (attention?.kind === "would_merge") return { tone: "info", text: "Nothing blocks this merge. Autonomy is trial, so the factory waits for you." };
  if (attention?.kind === "revert_failed") return { tone: "destructive", text: `Main is red, and the revert failed: ${attention.reason}` };
  if (attention?.kind === "interrupted") return { tone: "neutral", text: "The turn was interrupted and nobody moved the job on. Send a message to continue." };
  return null;
}

function Explanation({ item }: { item: InboxItem }) {
  const explanation = explanationOf(item, useMe());
  if (!explanation) return null;
  return <p className={cn("rounded-md border px-3 py-2 text-pretty break-words", TONE_BANNER[explanation.tone])}>{explanation.text}</p>;
}

function Dismiss({ item, offer }: { item: InboxItem; offer: JobActions["dismiss"] }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState<DismissState, FormData>(dismissItem, { kind: "idle" });
  if (typeof offer !== "string") return null;
  const waiting = pending || state.kind === "recorded";
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="job" value={item.card.id} />
      <input type="hidden" name="item" value={offer} />
      <input type="hidden" name="requestId" value={requestId} />
      <Button type="submit" variant="ghost" size="sm" disabled={waiting} className="press text-muted-foreground">
        {waiting ? <Spinner /> : <EyeOffIcon />}
        Dismiss
      </Button>
      {state.kind === "error" ? (
        <p className="text-xs text-destructive-foreground" aria-live="polite">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

function Message({ job, offer, label, placeholder, button }: { job: string; offer: JobActions["steer"]; label: string; placeholder: string; button: string }) {
  const id = useId();
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [text, setText] = useState("");
  const [state, action, pending] = useActionState(async (previous: ControlFormState, form: FormData) => {
    const next = await controlJob(previous, form);
    if (next.kind === "recorded") {
      setText("");
      setRequestId(crypto.randomUUID());
    }
    return next;
  }, { kind: "idle" });
  const allowed = offer === true;
  return (
    <form action={action} className="flex flex-col gap-2" aria-label={label}>
      <input type="hidden" name="job" value={job} />
      <input type="hidden" name="action" value="message" />
      <input type="hidden" name="requestId" value={requestId} />
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        {label}
      </label>
      <Textarea id={id} name="text" rows={1} maxLength={MESSAGE_TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} disabled={!allowed || pending} placeholder={placeholder} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {offer !== true ? (
          <p className="text-xs text-muted-foreground">{NO_TEXT[offer.no]}</p>
        ) : state.kind === "error" ? (
          <p className="text-xs text-destructive-foreground" aria-live="polite">
            {state.message}
          </p>
        ) : state.kind === "recorded" ? (
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Sent. The agent picks it up in its next turn.
          </p>
        ) : null}
        <Button type="submit" size="sm" variant="outline" disabled={!allowed || pending || text.trim() === ""} className="press ms-auto">
          {pending ? <Spinner /> : <SendIcon />}
          {button}
        </Button>
      </div>
    </form>
  );
}

function Retry({ card, offer }: { card: BoardCard; offer: JobActions["retryJob"] }) {
  const id = useId();
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState(async (previous: RetryJobState, form: FormData) => {
    const next = await retryJob(previous, form);
    if (next.kind === "recorded") setRequestId(crypto.randomUUID());
    return next;
  }, { kind: "idle" });
  if (card.acts.retryOpen) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground" aria-live="polite">
        <Spinner className="size-3.5" />
        Starting attempt {card.attempt + 1}
      </p>
    );
  }
  const waiting = pending || state.kind === "recorded";
  return (
    <form action={action} className="flex flex-col gap-2" aria-label="Retry job">
      <input type="hidden" name="job" value={card.id} />
      <input type="hidden" name="from" value={card.attempt} />
      <input type="hidden" name="requestId" value={requestId} />
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
        Attempt {card.attempt + 1} starts from main on a fresh branch{card.pr ? `, and PR #${card.pr.number} is closed as superseded` : ""}.
      </label>
      <Textarea id={id} name="note" rows={1} maxLength={NOTE_MAX} disabled={offer !== true || waiting} placeholder={`What should attempt ${card.attempt + 1} do differently? (optional)`} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {offer !== true ? (
          <p className="text-xs text-muted-foreground">{NO_TEXT[offer.no]}</p>
        ) : state.kind === "error" ? (
          <p className="text-xs text-destructive-foreground" aria-live="polite">
            {state.message}
          </p>
        ) : null}
        <Button type="submit" size="sm" disabled={offer !== true || waiting} className="press ms-auto">
          {waiting ? <Spinner /> : <RotateCcwIcon />}
          Retry job
        </Button>
      </div>
    </form>
  );
}

function Merge({ card, offer }: { card: BoardCard; offer: JobActions["merge"] }) {
  if ("no" in offer) return offer.no === "not_offered" ? null : <p className="text-xs text-muted-foreground">Merge: {NO_TEXT[offer.no]}</p>;
  return <MergeButton key={offer.headSha} job={card.id} headSha={offer.headSha} />;
}

const spring = { type: "spring", duration: 0.3, bounce: 0 } as const;
const reveal = { duration: 0.2, ease: [0.23, 1, 0.32, 1] } as const;

function Actions({ item, now, at }: { item: InboxItem; now: number | null; at: Date }) {
  const { card } = item;
  const can = jobActions({ ...card.acts, dismissible: dismissibleItemOf(card, at) }, useMe());
  const actions = INBOX_ACTIONS[item.kind];
  const question = card.attention?.kind === "question" ? card.attention : null;
  const handBack = actions.includes("hand_back") && card.driver && (can.handBack === true || can.handBack === "force");
  return (
    <div className="flex flex-col gap-3 pt-1 pb-3 ps-3 pe-3 text-sm @md:ps-9">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="font-mono">{card.key}</span>
        <span className="truncate font-mono">{card.repo}</span>
        {card.attempt > 1 ? <span className="tabular-nums">Attempt {card.attempt}</span> : null}
        {card.pr ? (
          <a href={card.pr.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-2 hover:underline">
            <GitPullRequestIcon className="size-3" aria-hidden />#{card.pr.number}
          </a>
        ) : null}
        {now === null ? null : <span className="tabular-nums">Waiting {formatElapsed(now - item.since.getTime())}</span>}
        <Link href={jobPath(card.id)} className="ms-auto inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-2 hover:underline">
          Open job
          <ArrowUpRightIcon aria-hidden className="size-3" />
        </Link>
      </p>
      <Explanation item={item} />
      {question ? <QuestionCard job={card.id} question={question} answered={undefined} /> : null}
      {actions.includes("request_changes") ? <Message job={card.id} offer={can.steer} label="Request changes" placeholder="Tell the agent what to change in the PR" button="Request changes" /> : null}
      {actions.includes("steer") ? <Message job={card.id} offer={can.steer} label="Send a message" placeholder="Tell the agent how to continue" button="Send" /> : null}
      {actions.includes("retry_job") ? <Retry card={card} offer={can.retryJob} /> : null}
      <div className="flex flex-wrap items-start gap-2">
        {actions.includes("dismiss") ? <Dismiss item={item} offer={can.dismiss} /> : null}
        <div className="ms-auto flex flex-wrap items-start justify-end gap-2">
          {actions.includes("stop") && can.stop === true ? <StopButton job={card.id} /> : null}
          {actions.includes("retry_revert") && can.retryRevert === true ? <RetryRevertButton job={card.id} /> : null}
          {handBack && card.driver ? <HandBackButton job={card.id} acts={card.acts} holder={card.driver.by} forced={can.handBack === "force"} /> : null}
          {actions.includes("approve_merge") ? <Merge card={card} offer={can.merge} /> : null}
        </div>
      </div>
    </div>
  );
}

const panelOpen = { height: "auto", opacity: 1, display: "block" } as const;
const panelClosed = { height: 0, opacity: 0, transitionEnd: { display: "none" } } as const;

export interface InboxRowProps {
  item: InboxItem;
  now: number | null;
  at: Date;
  expanded: boolean;
  /** Keeps a collapsed panel mounted but hidden, so a half-written answer survives collapsing the row. */
  keepPanel?: boolean;
  onToggle?: () => void;
  /** Follows the title link; Enter on the focused row button calls it once the row is expanded. */
  onOpen?: () => void;
  titleRef?: (link: HTMLAnchorElement | null) => void;
  itemProps?: Partial<ListItemProps>;
}

/** One dense line per item. The overlay button expands the row; the title stays a link to the job. */
export function InboxRow({ item, now, at, expanded, keepPanel = false, onToggle, onOpen, titleRef, itemProps }: InboxRowProps) {
  const { card } = item;
  const { icon: Icon, tone } = KIND[item.kind];
  const panelId = useId();
  const active = itemProps?.["data-active"] === true;
  const age = now === null ? "" : shortAge(now - item.since.getTime());
  const reason = reasonOf(item);
  const onButtonKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    // A held Enter repeats, and each repeat would click the button again or open the job it just expanded.
    if (event.key === "Enter" && event.repeat) {
      event.preventDefault();
      return;
    }
    if (event.key !== "Enter" || !expanded || !onOpen || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    onOpen();
  };
  return (
    <li {...itemProps} data-item={item.key} data-kind={item.kind} data-expanded={expanded || undefined} className={cn("scroll-mt-12 scroll-mb-12 rounded-md outline-none", expanded && "bg-accent/40")}>
      <div className={cn("relative flex h-9 items-center gap-2.5 rounded-md px-3 text-[13px] transition-colors duration-150 hover:bg-accent/60", active && !expanded && "bg-accent/60")}>
        {active ? <motion.span layoutId="inbox-cursor" transition={spring} aria-hidden className="absolute inset-y-1.5 left-0 w-0.5 rounded-full bg-primary" /> : null}
        <button type="button" onClick={onToggle} onKeyDown={onButtonKeyDown} aria-expanded={expanded} aria-controls={expanded ? panelId : undefined} aria-label={`Details for ${card.title}`} className="absolute inset-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring" />
        <Icon aria-hidden className={cn("pointer-events-none relative size-3.5 shrink-0", TONE_TEXT[tone])} />
        <span className="pointer-events-none relative min-w-0 flex-1 truncate">
          <Link ref={titleRef} href={jobPath(card.id)} className="pointer-events-auto font-medium underline-offset-4 hover:underline">
            {card.title}
          </Link>
        </span>
        <span className="pointer-events-none relative hidden w-40 shrink-0 truncate text-right font-mono @3xl:w-52 text-xs text-muted-foreground/72 @xl:block">{card.repo}</span>
        <span className="sr-only @xl:hidden">{card.repo}</span>
        <span className="pointer-events-none relative hidden h-5 shrink-0 items-center rounded-full border px-2 text-[11px] text-muted-foreground @xs:inline-flex">{reason}</span>
        <span className="sr-only @xs:hidden">{reason}</span>
        <span className="pointer-events-none relative w-8 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
          {age === "" ? null : <span className="sr-only">waiting </span>}
          {age}
        </span>
      </div>
      {expanded || keepPanel ? (
        <motion.div id={panelId} initial={{ height: 0, opacity: 0 }} animate={expanded ? panelOpen : panelClosed} transition={reveal} inert={!expanded} className="overflow-hidden">
          <Actions item={item} now={now} at={at} />
        </motion.div>
      ) : null}
    </li>
  );
}
