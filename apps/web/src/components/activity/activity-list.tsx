"use client";

import type { ActivitySubject } from "@factory/db";
import type { Activity, ActivityAction } from "@factory/events";
import {
  CircleStopIcon,
  EyeOffIcon,
  FilePlusIcon,
  FolderPlusIcon,
  GitMergeIcon,
  HandIcon,
  KeyRoundIcon,
  LinkIcon,
  type LucideIcon,
  MessageCircleReplyIcon,
  MessageSquareIcon,
  PauseIcon,
  PowerIcon,
  PowerOffIcon,
  RotateCcwIcon,
  SlidersHorizontalIcon,
  TerminalIcon,
  UnlinkIcon,
  UserCheckIcon,
  UserMinusIcon,
  UserPlusIcon,
  UserXIcon,
  Undo2Icon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ListItemProps, useListKeys } from "@/components/kit/use-list-keys";
import { LocalTime } from "@/components/local-time";
import { jobPath } from "@factory/core";
import { cn } from "@/lib/utils";
import { Who } from "./actor-names";

const ACTION: Record<ActivityAction, { verb: string; icon: LucideIcon }> = {
  filed: { verb: "filed", icon: FilePlusIcon },
  answered: { verb: "answered", icon: MessageCircleReplyIcon },
  steered: { verb: "sent a message to", icon: MessageSquareIcon },
  interrupted: { verb: "interrupted", icon: PauseIcon },
  stopped: { verb: "stopped", icon: CircleStopIcon },
  took_over: { verb: "took over", icon: HandIcon },
  handed_back: { verb: "handed back", icon: Undo2Icon },
  forced_hand_back: { verb: "forced a hand back of", icon: Undo2Icon },
  approved_merge: { verb: "pressed Merge on", icon: GitMergeIcon },
  retried_job: { verb: "retried", icon: RotateCcwIcon },
  retried_pr: { verb: "retried the PR of", icon: RotateCcwIcon },
  retried_revert: { verb: "retried the revert of", icon: RotateCcwIcon },
  dismissed: { verb: "dismissed an inbox item of", icon: EyeOffIcon },
  ran_command: { verb: "ran a command in", icon: TerminalIcon },
  invited: { verb: "invited", icon: UserPlusIcon },
  revoked_invite: { verb: "revoked the invite of", icon: UserXIcon },
  joined: { verb: "joined the team", icon: UserCheckIcon },
  removed: { verb: "removed", icon: UserMinusIcon },
  changed_settings: { verb: "changed the", icon: SlidersHorizontalIcon },
  changed_repo_policy: { verb: "changed the policy of", icon: SlidersHorizontalIcon },
  added_repo: { verb: "added", icon: FolderPlusIcon },
  enabled_repo: { verb: "enabled", icon: PowerIcon },
  disabled_repo: { verb: "disabled", icon: PowerOffIcon },
  saved_secret: { verb: "saved a secret of", icon: KeyRoundIcon },
  removed_secret: { verb: "removed a secret of", icon: KeyRoundIcon },
  linked_account: { verb: "linked an account", icon: LinkIcon },
  unlinked_account: { verb: "disconnected an account", icon: UnlinkIcon },
  saved_source: { verb: "saved the connection to", icon: KeyRoundIcon },
};

const SOURCE_LABEL = { linear: "Linear", slack: "Slack" } as const;

/** A job page's own activity has no subject: every row is about that job. */
export type ActivityEntry = Activity & { subject?: ActivitySubject };

function Subject({ entry }: { entry: ActivityEntry }) {
  const { subject } = entry;
  if (subject === undefined) return "this job";
  if (subject.kind === "member") return entry.action === "joined" ? null : <span className="font-medium text-foreground">{subject.login}</span>;
  if (subject.kind === "settings") return <span className="font-medium text-foreground">settings</span>;
  if (subject.kind === "repo") return <span className="font-mono font-medium text-foreground">{subject.repo}</span>;
  if (subject.kind === "account") return null;
  if (subject.kind === "source") return <span className="font-medium text-foreground">{SOURCE_LABEL[subject.source]}</span>;
  return (
    <Link href={jobPath(subject.job)} className="font-medium text-foreground underline-offset-4 hover:underline">
      {subject.title ?? subject.job}
    </Link>
  );
}

function Row({ entry, item }: { entry: ActivityEntry; item?: ListItemProps }) {
  const { verb, icon: Icon } = ACTION[entry.action];
  const subject = <Subject entry={entry} />;
  const detail = entry.action === "filed" && entry.subject !== undefined ? "" : entry.detail;
  return (
    <li {...item} className={cn("flex gap-3 py-2.5 outline-none", item && "-mx-2 scroll-mt-12 scroll-mb-12 rounded-md px-2 data-active:bg-accent/60")} data-key={entry.key}>
      <span aria-hidden className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
        <Icon className="size-3.5" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          <Who actor={entry.actor} /> {verb} {subject}
          {entry.attempt !== null && entry.attempt > 1 ? <span> (attempt {entry.attempt})</span> : null}
        </p>
        {detail ? <p className="line-clamp-2 text-xs whitespace-pre-wrap text-muted-foreground [overflow-wrap:anywhere]">{detail}</p> : null}
      </div>
      <LocalTime iso={entry.at} className="shrink-0 whitespace-nowrap pt-0.5 text-xs text-muted-foreground tabular-nums" />
    </li>
  );
}

const jobOf = (entry: ActivityEntry) => (entry.subject?.kind === "job" ? entry.subject.job : null);

/** The feed with J/K and the arrows moving through it, and Enter opening the job a row is about. */
function KeyedActivity({ entries, label }: { entries: readonly ActivityEntry[]; label: string }) {
  const router = useRouter();
  const { getItemProps } = useListKeys({
    ids: entries.map((entry) => entry.key),
    onOpen: (key) => {
      const entry = entries.find((e) => e.key === key);
      const job = entry ? jobOf(entry) : null;
      if (job) router.push(jobPath(job));
    },
  });
  return (
    <ol aria-label={label} className="flex flex-col divide-y">
      {entries.map((entry) => (
        <Row key={entry.key} entry={entry} item={getItemProps(entry.key)} />
      ))}
    </ol>
  );
}

/** `keys` turns on J/K and Enter, for the Activity page; a job page's own feed sits among other keys and leaves them off. */
export function ActivityList({ entries, label, keys = false }: { entries: readonly ActivityEntry[]; label: string; keys?: boolean }) {
  if (keys) return <KeyedActivity entries={entries} label={label} />;
  return (
    <ol aria-label={label} className="flex flex-col divide-y">
      {entries.map((entry) => (
        <Row key={entry.key} entry={entry} />
      ))}
    </ol>
  );
}
