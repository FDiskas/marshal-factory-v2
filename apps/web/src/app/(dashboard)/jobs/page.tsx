import { cursorText } from "@factory/core";
import { jobKeyOf, listJobs, listRepos } from "@factory/db";
import { ChevronDownIcon, KanbanIcon, ListIcon } from "lucide-react";
import { FilterBar } from "@/components/jobs/filter-bar";
import { jobsHref, type JobsLayout, jobsLocationOf } from "@/components/jobs/jobs-url";
import { JobsLink } from "@/components/jobs/keep-job";
import { JobsWorkspace } from "@/components/jobs/jobs-workspace";
import { KbdHint } from "@/components/kit/kbd-hint";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { jobsViewOf, type SearchParams } from "../../../list-query";
import { requirePrincipal } from "../../../principal";
import { db } from "../../../services";
import { jobPanelContent } from "./job-panel-content";
import { loadJobPanel } from "./panel-action";

export const dynamic = "force-dynamic";

const PAGE = 50;

const LAYOUTS: readonly { layout: JobsLayout; label: string; icon: typeof ListIcon }[] = [
  { layout: "list", label: "List", icon: ListIcon },
  { layout: "board", label: "Board", icon: KanbanIcon },
];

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
    location.job ? jobPanelContent(location.job, now) : null,
  ]);
  const query = new URLSearchParams(view.readParams);
  if (!list) query.set("view", location.layout);
  const listHref = (after: string | null) => {
    const params = new URLSearchParams(view.readParams);
    if (after !== null) params.set("after", after);
    return jobsHref(params, {});
  };
  const rows = page?.rows ?? [];
  return (
    <Page
      title="Jobs"
      width="full"
      actions={
        <SegmentedControl size="sm" aria-label="Layout">
          {LAYOUTS.map(({ layout, label, icon: Icon }) => (
            <SegmentedControlItem key={layout} aria-current={location.layout === layout ? "page" : undefined} render={<JobsLink href={jobsHref(query, { layout })} scroll={false} />}>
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
        jobs={rows.map((row) => ({ ...row, key: jobKeyOf(row.id) }))}
        boardFilter={{ repo: view.filter.repo, harness: view.filter.harness }}
        stageGroup={view.filter.group}
        selected={location.job}
        panel={panel}
        loadPanel={loadJobPanel}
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
                <Button variant="ghost" size="sm" render={<JobsLink href={listHref(null)} />}>
                  Newest
                </Button>
              ) : null}
              {page?.next ? (
                <Button variant="ghost" size="sm" render={<JobsLink href={listHref(cursorText(page.next))} />}>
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
