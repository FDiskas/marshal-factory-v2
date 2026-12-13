"use client";

import { awakeSeconds, type BoardCard as Card, harnessLine, jobPath } from "@factory/core";
import { GitPullRequestIcon, HandIcon, ListChecksIcon } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import type { Ref } from "react";
import { Who } from "@/components/activity/actor-names";
import type { StatusTone } from "@/components/jobs/job-status";
import { statusOf } from "@/components/jobs/job-status";
import { type JobsNav, openOnPlainClick } from "@/components/jobs/jobs-nav";
import { useMe } from "@/components/me";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { formatElapsed } from "../../live/format";
import { Spend } from "../spend";

/** How long a card that just changed stage stays highlighted. */
const ARRIVAL_MS = 2_400;

const CARD_MOVE = { type: "spring", stiffness: 500, damping: 40 } as const;

const STATUS_TEXT: Readonly<Record<StatusTone, string>> = {
  warning: "text-warning-foreground",
  info: "text-info-foreground",
  error: "text-destructive-foreground",
  success: "text-success-foreground",
  secondary: "text-muted-foreground",
};

function TakenOver({ by }: { by: string }) {
  const mine = useMe().actor === by;
  return (
    <p className="flex min-w-0 items-center gap-1 text-xs text-info-foreground">
      <HandIcon aria-hidden className="size-3 shrink-0" />
      <span className="truncate">Taken over by {mine ? "you" : <Who actor={by} className="" />}</span>
    </p>
  );
}

function StatusLine({ card }: { card: Card }) {
  if (card.attention?.kind === "taken_over") return <TakenOver by={card.attention.by} />;
  const status = statusOf({ attention: card.attention, ci: card.ci, live: card.live, evidence: null });
  if (!status) return null;
  return (
    <p className={cn("flex min-w-0 items-center gap-1.5 text-xs", STATUS_TEXT[status.tone])} data-status={status.tone} aria-live={status.busy ? "polite" : undefined}>
      {status.busy ? <Spinner className="size-3 shrink-0" /> : null}
      <span className="truncate" title={status.line}>
        {status.line}
      </span>
    </p>
  );
}

const EVIDENCE_TEXT: Readonly<Record<NonNullable<Card["evidence"]>["tone"], string>> = { success: STATUS_TEXT.success, destructive: STATUS_TEXT.error, warning: STATUS_TEXT.warning, muted: STATUS_TEXT.secondary };

/** The recipe's checks as a footer mark beside the status line, so a question never hides them. */
function Evidence({ line }: { line: NonNullable<Card["evidence"]> }) {
  const count = /\d+\/\d+/.exec(line.text)?.[0];
  return (
    <span title={line.text} aria-label={line.text} data-evidence={line.tone} className={cn("inline-flex shrink-0 items-center gap-0.5 tabular-nums", EVIDENCE_TEXT[line.tone])}>
      <ListChecksIcon aria-hidden className="size-3" />
      {count}
    </span>
  );
}

function mergeRefs<T>(...refs: (Ref<T> | undefined)[]) {
  return (element: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    }
  };
}

// AnimatePresence in popLayout mode measures an exiting card through the ref it passes to each child.
export function BoardCard({ ref, card, now, movedAt, nav }: { ref?: Ref<HTMLLIElement>; card: Card; now: number; movedAt: number | undefined; nav?: JobsNav }) {
  const arriving = movedAt !== undefined && now - movedAt < ARRIVAL_MS;
  const selected = nav?.selected === card.id;
  const { ref: itemRef, ...item } = nav?.itemProps(card.id) ?? { ref: undefined };
  return (
    <motion.li
      ref={mergeRefs(ref, itemRef)}
      {...item}
      layout
      layoutId={card.id}
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.15 } }}
      transition={{ layout: CARD_MOVE, default: { duration: 0.2, ease: [0.23, 1, 0.32, 1] } }}
      data-job={card.id}
      data-stage={card.stage}
      data-selected={selected || undefined}
      className={cn(
        "group relative flex min-w-0 shrink-0 scroll-my-2 flex-col gap-1 overflow-hidden rounded-lg border bg-card p-2.5 text-[13px] outline-none transition-[border-color,background-color] duration-150 hover:border-input data-active:border-input focus-visible:ring-2 focus-visible:ring-ring",
        selected && "border-primary ring-1 ring-primary hover:border-primary data-active:border-primary",
      )}
    >
      {arriving ? (
        <motion.span
          key={movedAt}
          aria-hidden
          initial={{ opacity: 1 }}
          animate={{ opacity: 0 }}
          transition={{ duration: ARRIVAL_MS / 1000, ease: "easeOut" }}
          className="pointer-events-none absolute -inset-px rounded-lg ring-2 ring-foreground/20"
        />
      ) : null}
      <Link
        href={jobPath(card.id)}
        aria-label={`Open ${card.title}`}
        onClick={nav ? (event) => openOnPlainClick(event, () => nav.open(card.id)) : undefined}
        className="absolute inset-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <p className="line-clamp-2 font-medium leading-snug text-pretty break-words">{card.title}</p>
      <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
        <span className="shrink-0 font-mono">{card.key}</span>
        <span aria-hidden className="text-muted-foreground/48">
          ·
        </span>
        <span className="truncate font-mono">{card.repo}</span>
        {card.attempt > 1 ? <span className="ms-auto shrink-0 tabular-nums">Attempt {card.attempt}</span> : null}
      </p>
      <StatusLine card={card} />
      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <Badge variant="outline" className="max-w-full font-normal text-muted-foreground">
          {card.live?.state === "running" ? <Spinner className="size-2.5" aria-label="Working" /> : null}
          <span className="truncate">{harnessLine({ harness: card.harness, model: card.model ?? null })}</span>
        </Badge>
        <span className="shrink-0 tabular-nums" title="Time in this stage">
          {formatElapsed(now - card.stageAt.getTime())}
        </span>
        {card.evidence ? <Evidence line={card.evidence} /> : null}
        <span className="ms-auto flex min-w-0 items-center gap-2">
          <span className="truncate font-mono">
            <Spend model={card.spend.model} computeSeconds={awakeSeconds(card.spend.awake, now)} suffix={card.attempt > 1 && card.spend.model.usd !== null ? " total" : undefined} />
          </span>
          {card.pr ? (
            <a href={card.pr.url} target="_blank" rel="noreferrer" className="relative z-10 inline-flex shrink-0 items-center gap-0.5 rounded-sm font-medium text-foreground underline-offset-2 hover:underline">
              <GitPullRequestIcon className="size-3" aria-hidden />#{card.pr.number}
            </a>
          ) : null}
        </span>
      </div>
    </motion.li>
  );
}
