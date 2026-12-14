import { CronReading, type GateReading, type HeartbeatName, SweepReading, type TickStep, TickSteps } from "@factory/core";
import { deliveryRecorded } from "@factory/events";
import { sql } from "drizzle-orm";
import type { Queryable } from "./pool";
import { heartbeats } from "./schema";

/** A tick is stored as its steps in order, since jsonb does not keep an object's key order. */
export type Beat = { name: "reconcile"; detail: TickStep[] } | { name: "sweep"; detail: SweepReading } | { name: "cron"; detail: CronReading };

export async function recordHeartbeat(db: Queryable, beat: Beat, at: Date): Promise<void> {
  await db
    .insert(heartbeats)
    .values({ name: beat.name, at, detail: beat.detail })
    .onConflictDoUpdate({ target: heartbeats.name, set: { at, detail: beat.detail }, setWhere: sql`${heartbeats.at} <= ${at.toISOString()}::timestamptz` });
}

export interface Heartbeats {
  tick: { at: Date; steps: TickStep[] } | null;
  sweep: { at: Date; reading: SweepReading } | null;
  cron: { at: Date; reading: CronReading } | null;
}

export async function readHeartbeats(db: Queryable): Promise<Heartbeats> {
  const rows = new Map((await db.select().from(heartbeats)).map((row) => [row.name as HeartbeatName, row]));
  const tick = rows.get("reconcile");
  const steps = tick ? TickSteps.safeParse(tick.detail) : null;
  const sweep = rows.get("sweep");
  const reading = sweep ? SweepReading.safeParse(sweep.detail) : null;
  const cron = rows.get("cron");
  const gate = cron ? CronReading.safeParse(cron.detail) : null;
  return {
    tick: tick && steps?.success ? { at: tick.at, steps: steps.data } : null,
    sweep: sweep && reading?.success ? { at: sweep.at, reading: reading.data } : null,
    cron: cron && gate?.success ? { at: cron.at, reading: gate.data } : null,
  };
}

/**
 * The cron's one query each minute. The minimum over `job_wakes` scans one small row per job, as `dueWakes` already does
 * each tick; the rest are key lookups. Only with Slack connected does it read the newest event, walking back from the
 * end of the log past webhook deliveries: a delivery matters to Slack only once it moved a job, and that move is a job
 * event of its own.
 */
export async function readGate(db: Queryable): Promise<GateReading> {
  const { rows } = await db.execute<{ next_wake_at: string | Date | null; tick_at: string | Date | null; slack: boolean; newest_event_at: string | Date | null }>(sql`
    with slack as (select exists (select 1 from source_connections where source = 'slack' and state = 'connected') as connected)
    select
      (select min(wake_at) from job_wakes) as next_wake_at,
      (select at from heartbeats where name = 'reconcile') as tick_at,
      slack.connected as slack,
      case when slack.connected then (select created_at from events where type <> ${deliveryRecorded.type} order by seq desc limit 1) end as newest_event_at
    from slack`);
  const row = rows[0];
  const date = (value: string | Date | null | undefined) => (value ? new Date(value) : null);
  return { nextWakeAt: date(row?.next_wake_at), tickAt: date(row?.tick_at), slack: row?.slack ? { newestEventAt: date(row.newest_event_at) } : null };
}
