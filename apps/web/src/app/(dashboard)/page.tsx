import { can, repoHarness, resolveHarness, setupRemaining, workspaceHarness } from "@factory/core";
import { newestBaseSnapshotOverview, listConnections, listRepos, loadSettings, spendSummary } from "@factory/db";
import { ArrowRightIcon, GitBranchIcon } from "lucide-react";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { BaseSnapshotCard } from "@/components/base-snapshot-card";
import { HomeLists } from "@/components/home/home-lists";
import { HomeStats } from "@/components/home/home-stats";
import { Page } from "@/components/shell/page";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { requirePrincipal } from "../../principal";
import { db } from "../../services";
import { setupSteps } from "../../setup-steps";
import { NewJobForm } from "./new-job-form";

export const dynamic = "force-dynamic";

const DAY_MS = 86_400_000;

const baseNotice = (base: string | string[] | undefined) => (base === "started" || base === "not_started" ? base : null);

export default async function Home({ searchParams }: { searchParams: Promise<{ base?: string | string[] }> }) {
  const me = await requirePrincipal();
  const { base } = await searchParams;
  const now = new Date();
  const [connections, repos, overview, steps, settings, spend] = await Promise.all([
    listConnections(db().db),
    listRepos(db().db),
    newestBaseSnapshotOverview(db().db),
    setupSteps(),
    loadSettings(db().db),
    spendSummary(db().db, { from: new Date(now.getTime() - DAY_MS), to: now }, now),
  ]);
  const remaining = setupRemaining(steps);
  const mayChangeSettings = can(me.role, "change_settings");
  const connected = Object.fromEntries(connections.map((row) => [row.provider, row.method]));
  const enabled = repos.filter((repo) => repo.enabled).map((repo) => ({ fullName: repo.fullName, preset: resolveHarness([{ from: "repo", value: repoHarness(repo.policy) }, { from: "workspace", value: workspaceHarness(settings) }]) }));
  return (
    <Page title="Home">
      <HomeStats spend={{ turns: spend.total.turns, modelUsd: spend.total.model.usd, computeSeconds: spend.total.computeSeconds }} />
      {mayChangeSettings ? (
        <div className="flex flex-col gap-1 border-b pb-3">
          {remaining > 0 ? (
            <p className="flex min-h-7 items-center gap-2 text-xs text-muted-foreground" data-setup-remaining={remaining}>
              {remaining} setup {remaining === 1 ? "step is" : "steps are"} left.
              <Link href="/setup" className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
                Open the setup checklist
                <ArrowRightIcon aria-hidden className="size-3" />
              </Link>
            </p>
          ) : null}
          <BaseSnapshotCard overview={overview} notice={baseNotice(base)} />
        </div>
      ) : null}
      <section aria-labelledby="composer" className="flex flex-col gap-4 py-6 sm:py-10">
        <h2 id="composer" className="text-balance text-center font-semibold text-2xl tracking-tight">
          What should the factory build?
        </h2>
        {enabled.length > 0 ? (
          <NewJobForm submissionId={randomUUID()} repos={enabled} connected={connected} preset={workspaceHarness(settings)} />
        ) : (
          <Empty className="rounded-2xl border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GitBranchIcon />
              </EmptyMedia>
              <EmptyTitle>No repository to work on</EmptyTitle>
              <EmptyDescription>
                Add one on the <Link href="/repos">Repositories</Link> page.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </section>
      <HomeLists />
    </Page>
  );
}
