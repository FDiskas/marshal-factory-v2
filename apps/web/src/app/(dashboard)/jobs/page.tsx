import { cursorText } from "@factory/core";
import { jobKeyOf, listJobs, listRepos } from "@factory/db";
import { ChevronDownIcon, ListIcon } from "lucide-react";
import { FilterMenu, filterScope } from "@/components/jobs/filter-menu";
import { LayoutSwitch, NewJobButton } from "@/components/jobs/jobs-header";
import { EmptyPane } from "@/components/jobs/empty-pane";
import { jobsHref, jobsLocationOf } from "@/components/jobs/jobs-url";
import { JobsLink, OpenJobHints } from "@/components/jobs/keep-job";
import { JobsWorkspace } from "@/components/jobs/jobs-workspace";
import { KbdHint } from "@/components/kit/kbd-hint";
import { Page } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { jobsViewOf, type SearchParams } from "../../../list-query";
import { requirePrincipal } from "../../../principal";
import { db } from "../../../services";
import { jobPanelContent } from "./job-panel-content";
import { loadJobPanel } from "./panel-action";
import { pageTitle } from "@/lib/page-title";

export const metadata = pageTitle("Jobs");

export const dynamic = "force-dynamic";

const PAGE = 50;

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
      trail={filterScope(view.readParams, location.layout)}
      width="full"
      actions={
        <>
          <LayoutSwitch layout={location.layout} hrefs={{ list: jobsHref(query, { layout: "list" }), board: jobsHref(query, { layout: "board" }) }} />
          <FilterMenu location={location} read={view.readParams} choice={view.choice} repos={repos.map((repo) => repo.fullName)} />
          <NewJobButton />
        </>
      }
      summary={
        <span className="flex items-center gap-4">
          {list ? <span>{rows.length === 1 ? "1 job" : `${rows.length} jobs`} on this page</span> : null}
          <span className="hidden items-center gap-4 lg:flex">
            <KbdHint keys={["J", "K"]} label="move" />
            <KbdHint keys={["Enter"]} label="open" />
            <OpenJobHints />
          </span>
        </span>
      }
    >
      <JobsWorkspace
        layout={location.layout}
        jobs={rows.map((row) => ({ ...row, key: jobKeyOf(row.id) }))}
        boardFilter={{ repo: view.filter.repo, harness: view.filter.harness, model: view.filter.model }}
        stageGroup={view.filter.group}
        selected={location.job}
        panel={panel?.body ?? null}
        panelOk={panel?.ok ?? false}
        loadPanel={loadJobPanel}
        listFooter={
          rows.length === 0 ? (
            <EmptyPane
              icon={ListIcon}
              title="No jobs match"
              body={view.readParams.size > 0 ? "Clear a filter or pick a longer period." : "Jobs show up here once they are filed."}
              action={view.readParams.size > 0 ? null : <NewJobButton />}
            />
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
