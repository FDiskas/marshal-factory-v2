import type { JobId } from "@factory/core";
import { loadPrunedJob, resolveActors } from "@factory/db";
import { ActorNamesProvider } from "@/components/activity/actor-names";
import { PrunedJobSummary } from "@/components/job/pruned-job";
import { JobPanelFeed, PanelMessage } from "@/components/jobs/job-panel";
import { loadJobView } from "../../../live/job-view";
import { db } from "../../../services";

async function contentOf(job: JobId, readAt: Date) {
  const view = await loadJobView(db().db, job);
  if (view) {
    const names = await resolveActors(db().db, [...new Set(view.activity.map((a) => a.actor))]);
    return (
      <ActorNamesProvider names={names}>
        <JobPanelFeed key={job} job={job} initial={view} readAt={readAt.getTime()} />
      </ActorNamesProvider>
    );
  }
  const pruned = await loadPrunedJob(db().db, job);
  return pruned ? <PrunedJobSummary job={pruned} /> : <PanelMessage>No job has this id.</PanelMessage>;
}

/** The side panel's body for `job`. A failed read stays inside the panel, so the list around it keeps working. */
export async function jobPanelContent(job: JobId, readAt: Date) {
  try {
    return await contentOf(job, readAt);
  } catch (error) {
    console.error(JSON.stringify({ level: "error", component: "jobs", msg: "panel load failed", job, error: error instanceof Error ? error.message : String(error) }));
    return <PanelMessage>This job could not be loaded. Try again, or open it full screen.</PanelMessage>;
  }
}
