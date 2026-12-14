import { can, repoHarness, resolveHarness, workspaceHarness } from "@factory/core";
import { listConnections, listRepos, loadSettings } from "@factory/db";
import { GitBranchIcon } from "lucide-react";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { Greeting } from "@/components/home/greeting";
import { NeedsYouLink } from "@/components/home/needs-you-link";
import { Page } from "@/components/shell/page";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { requirePrincipal } from "../../principal";
import { db } from "../../services";
import { NewJobForm } from "./new-job-form";
import { pageTitle } from "@/lib/page-title";

export const metadata = pageTitle("Home");

export const dynamic = "force-dynamic";

export default async function Home() {
  const me = await requirePrincipal();
  const [connections, repos, settings] = await Promise.all([listConnections(db().db), listRepos(db().db), loadSettings(db().db)]);
  const mayChangeSettings = can(me.role, "change_settings");
  const connected = Object.fromEntries(connections.map((row) => [row.provider, row.method]));
  const enabled = repos.filter((repo) => repo.enabled).map((repo) => ({ fullName: repo.fullName, preset: resolveHarness([{ from: "repo", value: repoHarness(repo.policy) }, { from: "workspace", value: workspaceHarness(settings) }]) }));
  return (
    <Page title="Home" width="2xl" center actions={<NeedsYouLink />}>
      <section aria-label="New job" className="flex flex-col">
        {enabled.length > 0 ? (
          <NewJobForm submissionId={randomUUID()} login={me.login} repos={enabled} connected={connected} preset={workspaceHarness(settings)} manageRepos={mayChangeSettings} />
        ) : (
          <>
            <Greeting login={me.login} />
            <Empty className="rounded-xl border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <GitBranchIcon />
                </EmptyMedia>
                <EmptyTitle>No repository to work on</EmptyTitle>
                <EmptyDescription>{mayChangeSettings ? <>Add one on the <Link href="/repos">Repositories</Link> page.</> : "Ask the owner to add one."}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </>
        )}
      </section>
    </Page>
  );
}
