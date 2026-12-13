import { BOARD_COLUMNS, type BoardCard, harnessLine, type HarnessId, type JobId, type JobSpend, type Stage, STAGE_GROUPS, type StageGroup } from "@factory/core";
import type { JobListRow } from "@factory/db";
import { type JobStatus, statusOf } from "./job-status";

/** A page row from listJobs, with the job key the list shows. */
export type ListedJob = JobListRow & { key: string };

export interface ListRow {
  id: JobId;
  key: string;
  title: string;
  repo: string;
  agent: string;
  stage: Stage;
  archived: boolean;
  lastActivityAt: Date;
  spend: JobSpend;
  status: JobStatus | null;
  live: boolean;
}

/** What needs the owner first, then work in flight, then the finished. */
export const LIST_GROUPS: readonly StageGroup[] = ["waiting", "active", "failed", "merged", "archived"];

export function groupOf(stage: Stage, archived: boolean): StageGroup {
  if (archived) return "archived";
  return LIST_GROUPS.find((group) => !STAGE_GROUPS[group].archived && (STAGE_GROUPS[group].stages as readonly Stage[]).includes(stage)) ?? "active";
}

/** The board feed is live and the page read is not, so a job still on the board takes its stage, spend and status from its card. */
export function listRowOf(job: ListedJob, card: BoardCard | undefined): ListRow {
  return {
    id: job.id,
    key: job.key,
    title: job.title,
    repo: job.repo,
    agent: harnessLine(job),
    stage: card?.stage ?? job.stage,
    archived: job.archivedAt !== null,
    lastActivityAt: job.lastActivityAt,
    spend: card?.spend ?? job.spend,
    status: card ? statusOf(card) : null,
    live: card?.live?.state === "running",
  };
}

export interface RowGroup {
  group: StageGroup;
  rows: ListRow[];
}

/** Non-empty groups in LIST_GROUPS order; rows keep the page's newest-claim-first order. */
export function groupRows(rows: readonly ListRow[]): RowGroup[] {
  return LIST_GROUPS.map((group) => ({ group, rows: rows.filter((row) => groupOf(row.stage, row.archived) === group) })).filter((g) => g.rows.length > 0);
}

export interface BoardFilter {
  repo: string | null;
  harness: HarnessId | null;
}

export interface BoardColumn {
  stage: Stage;
  cards: BoardCard[];
}

const queuedOldestFirst = (stage: Stage, newestFirst: BoardCard[]) => (stage === "queued" ? [...newestFirst].reverse() : newestFirst);

/** One column per stage. Failed shows only while it holds a job. */
export function boardColumnsOf(cards: readonly BoardCard[], filter: BoardFilter): BoardColumn[] {
  const shown = cards.filter((card) => (filter.repo === null || card.repo === filter.repo) && (filter.harness === null || card.harness === filter.harness));
  return BOARD_COLUMNS.map((stage) => ({ stage, cards: queuedOldestFirst(stage, shown.filter((card) => card.stage === stage)) })).filter((column) => column.stage !== "failed" || column.cards.length > 0);
}

/** Merged and Failed show their newest cards until "Show all". */
export const TERMINAL_LIMIT = 20;
const TERMINAL: ReadonlySet<Stage> = new Set(["merged", "failed"]);

export function shownCards(column: BoardColumn, expanded: ReadonlySet<Stage>): { cards: BoardCard[]; hidden: number } {
  if (!TERMINAL.has(column.stage) || expanded.has(column.stage) || column.cards.length <= TERMINAL_LIMIT) return { cards: column.cards, hidden: 0 };
  return { cards: column.cards.slice(0, TERMINAL_LIMIT), hidden: column.cards.length - TERMINAL_LIMIT };
}
