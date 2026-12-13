import { computeUsd, formatRate, harnessLabel, modelLabel, type SpendLine, totalTokens } from "@factory/core";
import { loadSettings, spendSummary } from "@factory/db";
import Link from "next/link";
import { PeriodFields } from "@/components/list-filters";
import { ComputeCell, ModelPriceCell, TokensCell } from "@/components/spend-cells";
import { Button } from "@/components/ui/button";
import { SpendChart } from "@/components/insight/spend-chart";
import { Stat, StatsStrip } from "@/components/kit/stats";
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
  const series = { ...summary.series, points: summary.series.points.map(({ start, line }) => ({ start, modelUsd: line.model.usd, computeSeconds: line.computeSeconds, turns: line.turns })) };
  return (
    <Page title="Spend" width="5xl">
      <header className="flex flex-col gap-1">
        <p className="text-muted-foreground text-sm">
          Model spend and the compute estimate by agent, model and repository, from {utcText(view.period.from)} to {utcText(new Date(Math.min(view.period.to.getTime(), now.getTime())))} UTC.
        </p>
      </header>
      <form action="/spend" aria-label="Period" className="flex flex-wrap items-end gap-3">
        <PeriodFields choice={view.choice} from={view.from} to={view.to} all={null} />
        <Button type="submit" size="sm">
          Apply
        </Button>
      </form>
      <section aria-label="Totals" className="overflow-hidden rounded-xl border [&>div]:border-y-0">
        <StatsStrip>
          <Stat label="Model spend" value={<span title="What the harnesses priced. Codex and Cursor report no price; their turns count in Tokens.">{total.model.usd === null ? "no price" : formatUsd(total.model.usd)}</span>} />
          <Stat
            label="Compute estimate"
            value={<span title={`Up to ${formatRate(computeUsdPerHour)} while a sandbox is awake, the compute rate on the Settings page. Render records no suspend, so each piece of work counts until 15 minutes after it ends.`}>{total.computeSeconds > 0 ? computePrice(total.computeSeconds, computeUsdPerHour) : "none"}</span>}
            hint={`up to ${formatRate(computeUsdPerHour)} awake`}
          />
          <Stat label="Turns" value={<span title="Turns that ran and ended in the period. Not metered turns reported neither a price nor tokens.">{total.turns}</span>} hint={total.model.unmeteredTurns > 0 ? `${total.model.unmeteredTurns} not metered` : undefined} />
          <Stat label="Tokens" value={total.model.tokens === null ? "none" : formatTokens(totalTokens(total.model.tokens))} />
        </StatsStrip>
      </section>
      {total.turns > 0 || total.computeSeconds > 0 ? <SpendChart series={series} usdPerHour={computeUsdPerHour} /> : null}
      <Breakdown title="By agent" usdPerHour={computeUsdPerHour} rows={summary.byHarness.map((g) => ({ key: g.harness, name: harnessLabel(g.harness), line: g.line }))} />
      <Breakdown title="By model" usdPerHour={computeUsdPerHour} rows={summary.byModel.map((g) => ({ key: `${g.harness}:${g.model ?? ""}`, name: `${harnessLabel(g.harness)} · ${g.model === null ? "Default" : modelLabel(g.model)}`, line: g.line }))} />
      <Breakdown title="By repository" usdPerHour={computeUsdPerHour} rows={summary.byRepo.map((g) => ({ key: g.repo, name: g.repo, line: g.line }))} />
      <p className="text-muted-foreground text-xs">
        A turn counts in the period it ended in, under its job&apos;s agent and repository and the model it ran on. Compute counts each sandbox&apos;s awake time inside the period, under its job&apos;s agent, model and repository. Each job&apos;s own numbers are on the{" "}
        <Link href="/jobs" className="text-foreground underline underline-offset-4">
          jobs list
        </Link>
        .
      </p>
    </Page>
  );
}

const knownUsd = (line: SpendLine, usdPerHour: number) => (line.model.usd ?? 0) + computeUsd(line.computeSeconds, usdPerHour);

function Breakdown({ title, rows, usdPerHour }: { title: string; rows: { key: string; name: string; line: SpendLine }[]; usdPerHour: number }) {
  const byUsd = rows.some(({ line }) => knownUsd(line, usdPerHour) > 0);
  const weight = (line: SpendLine) => (byUsd ? knownUsd(line, usdPerHour) : line.turns);
  const top = Math.max(...rows.map(({ line }) => weight(line)), 0);
  return (
    <section aria-labelledby={headingId(title)} className="flex flex-col gap-2">
      <h2 id={headingId(title)} className="font-medium text-sm">
        {title}
      </h2>
      {rows.length === 0 ? (
        <p className="rounded-xl border px-4 py-6 text-center text-muted-foreground text-[13px]">Nothing ran in this period.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border">
          <Table aria-label={title} className="text-[13px] [&_td]:px-3 [&_td]:py-1.5 [&_th]:h-8 [&_th]:px-3 [&_th]:text-xs [&_th]:font-normal">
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
                  <TableCell className="min-w-48">
                    <span className="flex items-center gap-3">
                      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
                      <span aria-hidden className="h-1 w-16 shrink-0">
                        <span className="block h-full rounded-full bg-foreground/16" style={{ width: `${top > 0 ? Math.max(4, (weight(line) / top) * 100) : 0}%` }} />
                      </span>
                    </span>
                  </TableCell>
                  <ModelPriceCell model={line.model} />
                  <ComputeCell seconds={line.computeSeconds} />
                  <TokensCell tokens={line.model.tokens} />
                  <TableCell className="text-right tabular-nums">{line.turns}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">{line.model.unmeteredTurns}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

const headingId = (title: string) => `breakdown-${title.toLowerCase().replaceAll(" ", "-")}`;
