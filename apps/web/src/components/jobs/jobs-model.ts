import { BOARD_COLUMNS, type BoardCard, harnessLine, type HarnessId, type JobId, type JobSpend, type Stage, STAGE_GROUPS, type StageGroup } from "@factory/core";
import type { JobListRow, ModelFilter } from "@factory/db";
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

/**
 * Every card seen since the page was read. A card can leave the board while its job stays on the page, and the page
 * read is older than the card, so the row keeps the last card instead of jumping back to the page's stage.
 */
export function rememberCards(seen: ReadonlyMap<JobId, BoardCard>, cards: readonly BoardCard[]): ReadonlyMap<JobId, BoardCard> {
  if (cards.every((card) => seen.get(card.id) === card)) return seen;
  const next = new Map(seen);
  for (const card of cards) next.set(card.id, card);
  return next;
}

/** The page's rows with their live cards laid over them. The page asked for one stage group, so a row whose card moved out of it leaves. */
export function listRowsOf(jobs: readonly ListedJob[], seen: ReadonlyMap<JobId, BoardCard>, group: StageGroup | null): ListRow[] {
  return jobs.map((job) => listRowOf(job, seen.get(job.id))).filter((row) => group === null || groupOf(row.stage, row.archived) === group);
}

export interface RowGroup {
  group: StageGroup;
  rows: ListRow[];
}

/** Non-empty groups in LIST_GROUPS order; rows keep the page's newest-claim-first order. */
export function groupRows(rows: readonly ListRow[]): RowGroup[] {
  return LIST_GROUPS.map((group) => ({ group, rows: rows.filter((row) => groupOf(row.stage, row.archived) === group) })).filter((g) => g.rows.length > 0);
}

/**
 * The list's groups. `movedOut` marks a page that read rows when every one of them has since left the filtered
 * stage group, which the list says instead of showing an empty table.
 */
export function listGroupsOf(jobs: readonly ListedJob[], seen: ReadonlyMap<JobId, BoardCard>, group: StageGroup | null): { groups: RowGroup[]; movedOut: boolean } {
  const groups = groupRows(listRowsOf(jobs, seen, group));
  return { groups, movedOut: jobs.length > 0 && groups.length === 0 };
}

export interface BoardFilter {
  repo: string | null;
  harness: HarnessId | null;
  model: ModelFilter | null;
}

const modelMatches = (model: string | null, filter: ModelFilter | null) => filter === null || (filter.kind === "default" ? model === null : model === filter.model);

export interface BoardColumn {
  stage: Stage;
  cards: BoardCard[];
}

const queuedOldestFirst = (stage: Stage, newestFirst: BoardCard[]) => (stage === "queued" ? [...newestFirst].reverse() : newestFirst);

/** One column per stage. Failed shows only while it holds a job. */
export function boardColumnsOf(cards: readonly BoardCard[], filter: BoardFilter): BoardColumn[] {
  const shown = cards.filter((card) => (filter.repo === null || card.repo === filter.repo) && (filter.harness === null || card.harness === filter.harness) && modelMatches(card.model ?? null, filter.model));
  return BOARD_COLUMNS.map((stage) => ({ stage, cards: queuedOldestFirst(stage, shown.filter((card) => card.stage === stage)) })).filter((column) => column.stage !== "failed" || column.cards.length > 0);
}

/** Merged and Failed show their newest cards until "Show all". */
export const TERMINAL_LIMIT = 20;
const TERMINAL: ReadonlySet<Stage> = new Set(["merged", "failed"]);

export function shownCards(column: BoardColumn, expanded: ReadonlySet<Stage>): { cards: BoardCard[]; hidden: number } {
  if (!TERMINAL.has(column.stage) || expanded.has(column.stage) || column.cards.length <= TERMINAL_LIMIT) return { cards: column.cards, hidden: 0 };
  return { cards: column.cards.slice(0, TERMINAL_LIMIT), hidden: column.cards.length - TERMINAL_LIMIT };
}
