import { formatRate, harnessLabel, modelLabel, type SpendLine, totalTokens } from "@factory/core";
import { loadSettings, spendSummary } from "@factory/db";
import Link from "next/link";
import type { ReactNode } from "react";
import { PeriodFields } from "@/components/list-filters";
import { ComputeCell, ModelPriceCell, TokensCell } from "@/components/spend-cells";
import { Button } from "@/components/ui/button";
import { Card, CardPanel, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { computePrice, formatTokens, formatUsd } from "@/live/format";
import { type SearchParams, spendViewOf } from "../../../list-query";
import { requirePrincipal } from "../../../principal";
import { db } from "../../../services";
import { Page } from "@/components/shell/page";

export const dynamic = "force-dynamic";

const utcText = (at: Date) => at.toISOString().slice(0, 16).replace("T", " ");

export default async function SpendPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requirePrincipal();
  const now = new Date();
  const view = spendViewOf(await searchParams, now);
  const [summary, { computeUsdPerHour }] = await Promise.all([spendSummary(db().db, view.period, now), loadSettings(db().db)]);
  const { total } = summary;
  return (
    <Page title="Spend" width="5xl">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">
          Model spend and the compute estimate by agent, model and repository, from {utcText(view.period.from)} to {utcText(new Date(Math.min(view.period.to.getTime(), now.getTime())))} UTC.
        </p>
      </header>
      <form action="/spend" aria-label="Period" className="flex flex-wrap items-end gap-3">
        <PeriodFields choice={view.choice} from={view.from} to={view.to} all={null} />
        <Button type="submit" size="sm">
          Apply
        </Button>
      </form>
      <section aria-label="Totals" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Total label="Model spend" title="What the harnesses priced. Codex and Cursor report no price; their turns count in Tokens.">
          {total.model.usd === null ? "no price" : formatUsd(total.model.usd)}
        </Total>
        <Total label="Compute estimate" title={`Up to ${formatRate(computeUsdPerHour)} while a sandbox is awake, the compute rate on the Settings page. Render records no suspend, so each piece of work counts until 15 minutes after it ends.`}>
          {total.computeSeconds > 0 ? computePrice(total.computeSeconds, computeUsdPerHour) : "none"}
        </Total>
        <Total label="Tokens">{total.model.tokens === null ? "none" : formatTokens(totalTokens(total.model.tokens))}</Total>
        <Total label="Turns" title="Turns that ran and ended in the period. Not metered turns reported neither a price nor tokens.">
          {total.turns}
          {total.model.unmeteredTurns > 0 ? <span className="ml-1 text-sm font-normal text-muted-foreground">({total.model.unmeteredTurns} not metered)</span> : null}
        </Total>
      </section>
      <Breakdown title="By agent" rows={summary.byHarness.map((g) => ({ key: g.harness, name: harnessLabel(g.harness), line: g.line }))} />
      <Breakdown title="By model" rows={summary.byModel.map((g) => ({ key: `${g.harness}:${g.model ?? ""}`, name: `${harnessLabel(g.harness)} · ${g.model === null ? "Default" : modelLabel(g.model)}`, line: g.line }))} />
      <Breakdown title="By repository" rows={summary.byRepo.map((g) => ({ key: g.repo, name: g.repo, line: g.line }))} />
      <p className="text-sm text-muted-foreground">
        A turn counts in the period it ended in, under its job&apos;s agent and repository and the model it ran on. Compute counts each sandbox&apos;s awake time inside the period, under its job&apos;s agent, model and repository. Each job&apos;s own numbers are on the{" "}
        <Link href="/jobs" className="text-foreground underline underline-offset-4">
          jobs list
        </Link>
        .
      </p>
    </Page>
  );
}

function Total({ label, title, children }: { label: string; title?: string; children: ReactNode }) {
  return (
    <Card title={title}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
      </CardHeader>
      <CardPanel>
        <p className="text-xl font-semibold tabular-nums">{children}</p>
      </CardPanel>
    </Card>
  );
}

function Breakdown({ title, rows }: { title: string; rows: { key: string; name: string; line: SpendLine }[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{title}</h2>
        </CardTitle>
      </CardHeader>
      <CardPanel>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing ran in this period.</p>
        ) : (
          <Table aria-label={title}>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead className="text-right">Model spend</TableHead>
                <TableHead className="text-right">Compute</TableHead>
                <TableHead className="text-right">Tokens</TableHead>
                <TableHead className="text-right">Turns</TableHead>
                <TableHead className="text-right">Not metered</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ key, name, line }) => (
                <TableRow key={key} data-key={key}>
                  <TableCell className="font-medium">{name}</TableCell>
                  <ModelPriceCell model={line.model} />
                  <ComputeCell seconds={line.computeSeconds} />
                  <TokensCell tokens={line.model.tokens} />
                  <TableCell className="text-right tabular-nums">{line.turns}</TableCell>
                  <TableCell className="text-right tabular-nums">{line.model.unmeteredTurns}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardPanel>
    </Card>
  );
}
