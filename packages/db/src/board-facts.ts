import type { JobId, TurnId } from "@factory/core";
import { commandRequested, jobClaimed, prDispatched, prFailed, prOpened, sandboxReleased, turnEnded, turnRequested, turnStarted, workspaceSetUp } from "@factory/events";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { Db, Tx } from "./pool";
import type { Projection } from "./projections";
import { EVENT_COLUMNS, type LogEvent } from "./read";
import { attempts, events, jobs, turns } from "./schema";
import { parseStream, type StreamKey } from "./streams";

/**
 * The card facts the board reads, folded from the job and attempt streams onto jobs, attempts and turns. Each fold also
 * advances its stream's facts_version, but only from the version just before it, so a version that a build without these
 * facts appended leaves a gap that repairBoardFacts finds and refolds.
 */
export const boardFactsProjection: Projection = { table: "jobs", apply: foldBoardFact };

async function foldBoardFact(tx: Tx, event: LogEvent): Promise<void> {
  const key = parseStream(event.stream);
  if (key.kind === "job") return foldJobFact(tx, key.job, event);
  if (key.kind === "attempt") return foldAttemptFact(tx, key.job, key.attempt, event);
}

async function foldJobFact(tx: Tx, job: JobId, event: LogEvent): Promise<void> {
  switch (event.type) {
    case jobClaimed.type:
      await tx.update(jobs).set({ claimTx: event.tx }).where(eq(jobs.id, job));
      break;
    case sandboxReleased.type: {
      const { attempt } = sandboxReleased.payload.parse(event.payload);
      await tx.update(attempts).set({ sandboxReleased: true }).where(and(eq(attempts.job, job), eq(attempts.n, attempt)));
      break;
    }
  }
  await tx.update(jobs).set({ factsVersion: event.streamVersion }).where(and(eq(jobs.id, job), eq(jobs.factsVersion, event.streamVersion - 1)));
}

async function foldAttemptFact(tx: Tx, job: JobId, attempt: number, event: LogEvent): Promise<void> {
  const ofAttempt = and(eq(attempts.job, job), eq(attempts.n, attempt));
  const ofTurn = (turn: TurnId) => eq(turns.id, turn);
  switch (event.type) {
    case turnRequested.type:
    case turnStarted.type:
    case turnEnded.type:
      await touchTurnActivity(tx, job);
      break;
    case prDispatched.type:
      await tx.update(attempts).set({ prDispatched: true }).where(ofAttempt);
      await tx
        .update(turns)
        .set({ prDispatches: sql`${turns.prDispatches} + 1`, prFailure: null })
        .where(ofTurn(prDispatched.payload.parse(event.payload).turn_id));
      break;
    case prFailed.type: {
      const { turn_id, reason } = prFailed.payload.parse(event.payload);
      await tx
        .update(turns)
        .set({ prFailures: sql`${turns.prFailures} + 1`, prFailure: reason })
        .where(ofTurn(turn_id));
      break;
    }
    case prOpened.type:
      await tx.update(turns).set({ prOpened: true, prFailure: null }).where(ofTurn(prOpened.payload.parse(event.payload).turn_id));
      break;
    case commandRequested.type:
      await tx.update(attempts).set({ hasCommands: true }).where(ofAttempt);
      break;
    case workspaceSetUp.type: {
      const setUp = workspaceSetUp.payload.parse(event.payload);
      if (!setUp.ok) await tx.update(attempts).set({ setupStep: setUp.step, setupExitCode: setUp.exit_code }).where(and(ofAttempt, isNull(attempts.setupStep)));
      break;
    }
  }
  await tx.update(attempts).set({ factsVersion: event.streamVersion }).where(and(ofAttempt, eq(attempts.factsVersion, event.streamVersion - 1)));
}

/** jobs.turn_activity_at, refolded from the job's turns after one of them was requested, started or ended. */
async function touchTurnActivity(tx: Tx, job: JobId): Promise<void> {
  await tx.execute(sql`update ${jobs} set turn_activity_at = (select max(coalesce(${turns.endedAt}, ${turns.startedAt}, ${turns.requestedAt})) from ${turns} where ${turns.job} = ${job}) where ${jobs.id} = ${job}`);
}

/** Clears the facts one stream folds and folds its whole log again with foldBoardFact, so facts_version ends at the head. */
async function refoldStream(tx: Tx, key: Extract<StreamKey, { kind: "job" | "attempt" }>, stream: string): Promise<void> {
  if (key.kind === "job") {
    await tx.update(jobs).set({ claimTx: null, factsVersion: 0 }).where(eq(jobs.id, key.job));
    await tx.update(attempts).set({ sandboxReleased: false }).where(eq(attempts.job, key.job));
  } else {
    await tx.update(turns).set({ prDispatches: 0, prFailures: 0, prOpened: false, prFailure: null }).where(and(eq(turns.job, key.job), eq(turns.attempt, key.attempt)));
    await tx
      .update(attempts)
      .set({ prDispatched: false, hasCommands: false, setupStep: null, setupExitCode: null, factsVersion: 0 })
      .where(and(eq(attempts.job, key.job), eq(attempts.n, key.attempt)));
  }
  let head = 0;
  for (;;) {
    const batch = await tx.select(EVENT_COLUMNS).from(events).where(and(eq(events.stream, stream), sql`${events.streamVersion} > ${head}`)).orderBy(asc(events.streamVersion)).limit(500);
    if (batch.length === 0) break;
    for (const event of batch) await foldBoardFact(tx, event);
    head = batch.at(-1)!.streamVersion;
  }
  if (key.kind === "job") await tx.update(jobs).set({ factsVersion: head }).where(eq(jobs.id, key.job));
  else await tx.update(attempts).set({ factsVersion: head }).where(and(eq(attempts.job, key.job), eq(attempts.n, key.attempt)));
}

/**
 * Stored facts heal from the log. A job or attempt whose facts_version is behind its stream's head had events folded by a
 * build that did not keep these facts (an older workflows build during a deploy), so this refolds that stream. Idempotent:
 * a stream already at its head is not listed, and a refold that races a new event leaves a gap the next run closes.
 */
export async function repairBoardFacts(db: Db, limit = 100): Promise<{ repaired: number }> {
  const { rows } = await db.execute<{ stream: string }>(sql`
    (select 'job:' || j.id as stream from ${jobs} j
      where j.facts_version < coalesce((select max(e.stream_version) from ${events} e where e.stream = 'job:' || j.id), 0))
    union all
    (select 'attempt:' || a.job || '#' || a.n as stream from ${attempts} a
      where a.facts_version < coalesce((select max(e.stream_version) from ${events} e where e.stream = 'attempt:' || a.job || '#' || a.n), 0))
    limit ${limit}`);
  let repaired = 0;
  const failed: string[] = [];
  for (const { stream } of rows) {
    const key = parseStream(stream);
    if (key.kind !== "job" && key.kind !== "attempt") continue;
    try {
      await db.transaction((tx) => refoldStream(tx, key, stream));
      repaired++;
    } catch (error) {
      failed.push(`${stream}: ${String(error).slice(0, 200)}`);
    }
  }
  if (failed.length > 0) throw new Error(`repairBoardFacts refolded ${repaired} streams and failed ${failed.length}: ${failed.slice(0, 3).join("; ")}`);
  return { repaired };
}
