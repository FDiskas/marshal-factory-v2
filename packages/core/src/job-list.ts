import { z } from "zod";
import { JobId } from "./ids";
import type { Stage } from "./stages";

/** In the jobs list's order: what needs the owner first, then work in flight, then the finished. */
export const STAGE_GROUPS = {
  waiting: { label: "Needs you", stages: ["waiting"], archived: false },
  active: { label: "Active", stages: ["queued", "triage", "investigating", "implementing", "verifying", "pr"], archived: false },
  failed: { label: "Failed", stages: ["failed"], archived: false },
  merged: { label: "Merged", stages: ["merged"], archived: false },
  archived: { label: "Archived", stages: ["merged", "failed"], archived: true },
} as const satisfies Record<string, { label: string; stages: readonly Stage[]; archived: boolean }>;

export type StageGroup = keyof typeof STAGE_GROUPS;
export const StageGroup = z.enum(Object.keys(STAGE_GROUPS) as [StageGroup, ...StageGroup[]]);

/** The jobs list shows these groups whole on its first page, so a job that may need the owner is never on a later page. The rest page by claim. */
export const UNPAGED_GROUPS: readonly StageGroup[] = ["waiting", "failed"];

export const PERIOD_PRESETS = {
  "7d": { label: "Last 7 days" },
  "30d": { label: "Last 30 days" },
  "90d": { label: "Last 90 days" },
  month: { label: "This month" },
} as const;

export type PeriodPreset = keyof typeof PERIOD_PRESETS;
export const PeriodPreset = z.enum(Object.keys(PERIOD_PRESETS) as [PeriodPreset, ...PeriodPreset[]]);

export interface Period {
  from: Date;
  to: Date;
}

const DAY_MS = 86_400_000;

export function presetPeriod(preset: PeriodPreset, now: Date): Period {
  switch (preset) {
    case "7d":
      return { from: new Date(now.getTime() - 7 * DAY_MS), to: now };
    case "30d":
      return { from: new Date(now.getTime() - 30 * DAY_MS), to: now };
    case "90d":
      return { from: new Date(now.getTime() - 90 * DAY_MS), to: now };
    case "month":
      return { from: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), to: now };
  }
}

export const dayPeriod = (firstUtcDay: Date, lastUtcDayIncluded: Date): Period => ({ from: firstUtcDay, to: new Date(lastUtcDayIncluded.getTime() + DAY_MS) });

/** `claimedUs` is microseconds since the epoch, Postgres' own precision. */
export interface JobListCursor {
  claimedUs: string;
  id: JobId;
}

export const cursorText = (cursor: JobListCursor) => `${cursor.claimedUs}.${cursor.id}`;

export const JobListCursor = z
  .string()
  .regex(/^\d{1,17}\./)
  .transform((text, ctx) => {
    const dot = text.indexOf(".");
    const id = JobId.safeParse(text.slice(dot + 1));
    if (!id.success) {
      ctx.addIssue({ code: "custom", message: "expected <microseconds>.<job id>" });
      return z.NEVER;
    }
    return { claimedUs: text.slice(0, dot), id: id.data };
  });

/**
 * Whether a read saw transaction `tx`, given the read's snapshot as `pg_current_snapshot()::text` ("xmin:xmax:xip,…").
 * The same test as Postgres's `pg_visible_in_snapshot`: below xmin it had finished, at or past xmax it had not started,
 * and in between it had finished unless it is listed as in progress. Both are 64-bit transaction ids, compared as bigints.
 */
export function snapshotSaw(snapshot: string, tx: string): boolean {
  const [xmin = "0", xmax = "0", running = ""] = snapshot.split(":");
  const id = BigInt(tx);
  if (id < BigInt(xmin)) return true;
  if (id >= BigInt(xmax)) return false;
  return !running.split(",").some((other) => other !== "" && BigInt(other) === id);
}

/**
 * The jobs list's order inside a group: newest claim first, then the job id, both descending. `jobListQuery` in
 * packages/db sorts by the same keys in SQL, so a row added live sits where the next read would put it.
 */
export function newestClaimFirst(a: { claimedAt: Date; id: string }, b: { claimedAt: Date; id: string }): number {
  return b.claimedAt.getTime() - a.claimedAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);
}
