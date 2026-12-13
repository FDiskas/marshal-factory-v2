import { cursorText, type JobId } from "@factory/core";
import { jobKeyOf, listJobs, listRepos, loadPrunedJob, resolveActors } from "@factory/db";
import { ChevronDownIcon, KanbanIcon, ListIcon } from "lucide-react";
import Link from "next/link";
import { ActorNamesProvider } from "@/components/activity/actor-names";
import { PrunedJobSummary } from "@/components/job/pruned-job";
import { FilterBar } from "@/components/jobs/filter-bar";
import { JobPanelFeed } from "@/components/jobs/job-panel";
import { jobsHref, type JobsLayout, jobsLocationOf } from "@/components/jobs/jobs-url";
import { JobsWorkspace } from "@/components/jobs/jobs-workspace";
import { KbdHint } from "@/components/kit/kbd-hint";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { jobsViewOf, type SearchParams } from "../../../list-query";
import { loadJobView } from "../../../live/job-view";
import { requirePrincipal } from "../../../principal";
import { db } from "../../../services";

export const dynamic = "force-dynamic";

const PAGE = 50;

const LAYOUTS: readonly { layout: JobsLayout; label: string; icon: typeof ListIcon }[] = [
  { layout: "list", label: "List", icon: ListIcon },
  { layout: "board", label: "Board", icon: KanbanIcon },
];

async function panelOf(job: JobId, readAt: Date) {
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
  return pruned ? <PrunedJobSummary job={pruned} /> : <p className="text-sm text-muted-foreground">No job has this id.</p>;
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePrincipal();
  const now = new Date();
  const search = await searchParams;
  const view = jobsViewOf(search, now);
  const location = jobsLocationOf(search);
  const list = location.layout === "list";
  const [page, repos, panel] = await Promise.all([
    list ? listJobs(db().db, { filter: view.filter, after: view.after, limit: PAGE }) : null,
    listRepos(db().db),
    location.job ? panelOf(location.job, now) : null,
  ]);
  const query = new URLSearchParams(view.readParams);
  if (view.after !== null) query.set("after", cursorText(view.after));
  if (!list) query.set("view", location.layout);
  const listHref = (after: string | null) => {
    const params = new URLSearchParams(view.readParams);
    if (after !== null) params.set("after", after);
    return jobsHref(params, { job: location.job });
  };
  const rows = page?.rows ?? [];
  return (
    <Page
      title="Jobs"
      width="full"
      actions={
        <SegmentedControl size="sm" aria-label="Layout">
          {LAYOUTS.map(({ layout, label, icon: Icon }) => (
            <SegmentedControlItem key={layout} aria-current={location.layout === layout ? "page" : undefined} render={<Link href={jobsHref(query, { layout, job: location.job })} scroll={false} />}>
              <Icon aria-hidden />
              {label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
      }
      summary={
        <span className="flex items-center gap-4">
          {list ? <span>{rows.length === 1 ? "1 job" : `${rows.length} jobs`} on this page</span> : null}
          <span className="hidden items-center gap-4 lg:flex">
            <KbdHint keys={["J", "K"]} label="move" />
            <KbdHint keys={["Enter"]} label="open" />
            {location.job ? <KbdHint keys={["Esc"]} label="close" /> : null}
            {location.job ? <KbdHint keys={["F"]} label="full screen" /> : null}
          </span>
        </span>
      }
    >
      <JobsWorkspace
        layout={location.layout}
        query={query.toString()}
        jobs={rows.map((row) => ({ ...row, key: jobKeyOf(row.id) }))}
        boardFilter={{ repo: view.filter.repo, harness: view.filter.harness }}
        selected={location.job}
        panel={panel}
        filterBar={<FilterBar location={location} read={view.readParams} choice={view.choice} repos={repos.map((repo) => repo.fullName)} />}
        listFooter={
          rows.length === 0 ? (
            <Empty className="m-4 border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ListIcon />
                </EmptyMedia>
                <EmptyTitle>No jobs match</EmptyTitle>
                <EmptyDescription>{view.readParams.size > 0 ? "Clear a filter or pick a longer period." : "Jobs show up here once they are filed."}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : view.after !== null || page?.next ? (
            <nav aria-label="Pages" className="flex justify-center gap-2 py-3">
              {view.after !== null ? (
                <Button variant="ghost" size="sm" render={<Link href={listHref(null)} />}>
                  Newest
                </Button>
              ) : null}
              {page?.next ? (
                <Button variant="ghost" size="sm" render={<Link href={listHref(cursorText(page.next))} />}>
                  <ChevronDownIcon />
                  Older
                </Button>
              ) : null}
            </nav>
          ) : null
        }
      />
    </Page>
  );
}
