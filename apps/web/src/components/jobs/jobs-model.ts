import { BOARD_COLUMNS, type BoardCard, harnessLine, snapshotSaw, type HarnessId, type JobId, type Source, sourceOf, type Stage, STAGE_GROUPS, StageGroup } from "@factory/core";
import type { JobGroupCounts, JobListRow, ModelFilter } from "@factory/db";
import { type JobStatus, statusOf } from "./job-status";

/** A page row from listJobs, with the job key the list shows. */
export type ListedJob = JobListRow & { key: string };

export interface ListRow {
  id: JobId;
  key: string;
  title: string;
  agent: string;
  stage: Stage;
  archived: boolean;
  lastActivityAt: Date;
  status: JobStatus | null;
  live: boolean;
}

/** What needs the owner first, then work in flight, then the finished: STAGE_GROUPS's order. */
export const LIST_GROUPS: readonly StageGroup[] = StageGroup.options;

export function groupOf(stage: Stage, archived: boolean): StageGroup {
  if (archived) return "archived";
  return LIST_GROUPS.find((group) => !STAGE_GROUPS[group].archived && (STAGE_GROUPS[group].stages as readonly Stage[]).includes(stage)) ?? "active";
}

/** The board feed is live and the page read is not, so a job still on the board takes its stage and status from its card. */
export function listRowOf(job: ListedJob, card: BoardCard | undefined): ListRow {
  return {
    id: job.id,
    key: job.key,
    title: job.title,
    agent: harnessLine(job),
    stage: card?.stage ?? job.stage,
    archived: job.archivedAt !== null,
    lastActivityAt: job.lastActivityAt,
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
  /** Every job in the group over all pages, as the page counted it, moved by what the live feed has shown since. */
  count: number;
}

const NO_COUNTS: JobGroupCounts = { waiting: 0, active: 0, failed: 0, merged: 0, archived: 0 };

/** Non-empty groups in LIST_GROUPS order; rows keep their order. `counts` are the page's totals, which a live move shifts by one. */
export function groupRows(rows: readonly ListRow[], read: readonly ListedJob[] = [], counts: JobGroupCounts = NO_COUNTS): RowGroup[] {
  const readIn = (group: StageGroup) => read.filter((job) => groupOf(job.stage, job.archivedAt !== null) === group).length;
  return LIST_GROUPS.map((group) => {
    const inGroup = rows.filter((row) => groupOf(row.stage, row.archived) === group);
    return { group, rows: inGroup, count: Math.max(inGroup.length, counts[group] + inGroup.length - readIn(group)) };
  }).filter((g) => g.rows.length > 0);
}

/** What the page read filtered on, so a job filed while the page is open joins only a list it belongs in. */
export interface ListScope {
  group: StageGroup | null;
  repo: string | null;
  harness: HarnessId | null;
  model: ModelFilter | null;
  source: Source | null;
  /** The page read's snapshot (`pg_current_snapshot()::text`). A job whose claim it did not see is in neither its rows nor its counts. */
  snapshot: string;
  /** False on any page after the first, or when the page's period ended before a new job could fall in it. */
  takesNew: boolean;
}

/**
 * Whether a page takes jobs filed after it was read: only the first page, and only when its period still runs. A preset
 * period means "up to now", so it stays open; a custom range ends at its last day.
 */
export function takesNewJobs(view: { after: unknown; choice: string; period: { to: Date } | null }, now: Date): boolean {
  if (view.after !== null) return false;
  return view.choice !== "custom" || view.period === null || view.period.to > now;
}

const modelMatches = (model: string | null, filter: ModelFilter | null) => filter === null || (filter.kind === "default" ? model === null : model === filter.model);

/** A card the page never read: a job filed since, as a row the list can show. */
const listedOf = (card: BoardCard): ListedJob => ({ id: card.id, key: card.key, title: card.title, repo: card.repo, harness: card.harness, model: card.model ?? null, stage: card.stage, archivedAt: null, claimedAt: card.stageAt, lastActivityAt: card.stageAt, spend: card.spend });

/**
 * Jobs filed since the read, newest first, as the list orders every group: the later claim transaction is the later
 * claim. The job id breaks a tie, as `listJobGroups` does.
 */
const newestClaimFirst = (a: { card: BoardCard; claimTx: bigint }, b: { card: BoardCard; claimTx: bigint }) => (a.claimTx === b.claimTx ? b.card.id.localeCompare(a.card.id) : a.claimTx > b.claimTx ? -1 : 1);

/**
 * The live cards the list should add: jobs whose claim the page's read did not see, that match its filters. The read
 * took rows and counts from that one snapshot, so each such job is missing from both, and is added and counted once.
 * An older job that only now shows on the board was seen by the read, so it is not new, whatever page it sits on. A card
 * with no claim transaction is treated as seen, so it never joins.
 */
export function newJobsOf(cards: readonly BoardCard[], read: readonly ListedJob[], scope: ListScope): ListedJob[] {
  if (!scope.takesNew || scope.snapshot === "") return [];
  const onPage = new Set(read.map((job) => job.id));
  return cards
    .flatMap((card) => (card.claimTx !== null && !onPage.has(card.id) && !snapshotSaw(scope.snapshot, card.claimTx) ? [{ card, claimTx: BigInt(card.claimTx) }] : []))
    .filter(({ card }) => (scope.repo === null || card.repo === scope.repo) && (scope.harness === null || card.harness === scope.harness) && modelMatches(card.model ?? null, scope.model) && (scope.source === null || sourceOf(card.id) === scope.source))
    .sort(newestClaimFirst)
    .map(({ card }) => listedOf(card));
}

/**
 * The list's groups. `movedOut` marks a page that read rows when every one of them has since left the filtered
 * stage group, which the list says instead of showing an empty table.
 */
export function listGroupsOf(jobs: readonly ListedJob[], seen: ReadonlyMap<JobId, BoardCard>, group: StageGroup | null, counts: JobGroupCounts = NO_COUNTS, added: readonly ListedJob[] = []): { groups: RowGroup[]; movedOut: boolean } {
  const groups = groupRows(listRowsOf([...added, ...jobs], seen, group), jobs, counts);
  return { groups, movedOut: jobs.length > 0 && groups.length === 0 };
}

export interface BoardFilter {
  repo: string | null;
  harness: HarnessId | null;
  model: ModelFilter | null;
}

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

/**
 * The card H/L or Left/Right lands on: the nearest column that way holding a card, at the same row or its last row.
 * Null at the edge, or when the active card is not on the board.
 */
export function cardBeside(columns: readonly (readonly JobId[])[], active: JobId | null, by: 1 | -1): JobId | null {
  if (active === null) return columns.find((column) => column.length > 0)?.[0] ?? null;
  const at = columns.findIndex((column) => column.includes(active));
  if (at === -1) return null;
  const row = columns[at]!.indexOf(active);
  for (let i = at + by; i >= 0 && i < columns.length; i += by) {
    const column = columns[i]!;
    if (column.length > 0) return column[Math.min(row, column.length - 1)] ?? null;
  }
  return null;
}
