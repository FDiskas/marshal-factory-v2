"use client";

import { awakeSeconds, jobPath, STAGE_GROUPS, type StageGroup } from "@factory/core";
import { ChevronRightIcon, ListIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { STAGE_META } from "@/components/board/stage-meta";
import { shortAge } from "@/components/home/home-model";
import { Spend } from "@/components/spend";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { ListRow, RowGroup } from "./jobs-model";
import { type JobsNav, openOnPlainClick } from "./jobs-nav";
import { jobsHref } from "./jobs-url";
import { JobsLink } from "./keep-job";

const COLUMNS = 8;

function Status({ row }: { row: ListRow }) {
  const { status } = row;
  return (
    <span className="flex min-w-0 items-center gap-1">
      {status ? (
        <Badge variant={status.tone} className="max-w-full" title={status.line}>
          {status.busy ? <Spinner className="size-2.5" /> : null}
          <span className="truncate">{status.label}</span>
        </Badge>
      ) : (
        <span className="truncate text-xs text-muted-foreground">{STAGE_META[row.stage].label}</span>
      )}
      {row.archived ? (
        <Badge variant="outline" className="font-normal text-muted-foreground">
          archived
        </Badge>
      ) : null}
    </span>
  );
}

function Row({ row, now, nav }: { row: ListRow; now: number; nav: JobsNav }) {
  const selected = nav.selected === row.id;
  const open = () => nav.open(row.id);
  return (
    <tr
      {...nav.itemProps(row.id)}
      data-job={row.id}
      data-selected={selected || undefined}
      onClick={(event) => {
        if (!event.defaultPrevented) openOnPlainClick(event, open);
      }}
      className={cn(
        "group h-10 scroll-mt-9 cursor-pointer border-b outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/60 data-active:bg-accent/60",
        selected && "bg-primary/4 ring-1 ring-primary ring-inset hover:bg-primary/6 data-active:bg-primary/6",
      )}
    >
      <td className="w-8 ps-4 pe-0">
        <span aria-label={STAGE_META[row.stage].label} title={STAGE_META[row.stage].label} className={cn("block size-2 rounded-full", STAGE_META[row.stage].dot, row.live && "animate-pulse motion-reduce:animate-none")} />
      </td>
      <td className="hidden w-24 px-2 font-mono text-xs whitespace-nowrap text-muted-foreground @lg:table-cell">{row.key}</td>
      <td data-title className="w-full max-w-0 truncate px-2 font-medium">
        <Link href={jobPath(row.id)} title={row.title} onClick={(event) => openOnPlainClick(event, open)} className="outline-none focus-visible:underline">
          {row.title}
        </Link>
      </td>
      <td className="w-32 max-w-32 px-2">
        <Status row={row} />
      </td>
      <td className="hidden w-44 max-w-44 truncate px-2 font-mono text-xs text-muted-foreground @2xl:table-cell">{row.repo}</td>
      <td className="hidden w-44 max-w-44 px-2 @5xl:table-cell">
        <Badge variant="outline" className="max-w-full font-normal text-muted-foreground">
          <span className="truncate">{row.agent}</span>
        </Badge>
      </td>
      <td className="hidden w-40 max-w-40 truncate px-2 text-right font-mono text-xs text-muted-foreground @4xl:table-cell">
        <Spend model={row.spend.model} computeSeconds={awakeSeconds(row.spend.awake, now)} />
      </td>
      <td className="w-12 pe-4 ps-2 text-right text-xs text-muted-foreground tabular-nums" title={`Last activity ${row.lastActivityAt.toISOString().slice(0, 16).replace("T", " ")} UTC`}>
        {shortAge(now - row.lastActivityAt.getTime())}
      </td>
    </tr>
  );
}

function GroupHeader({ group, count, collapsed, onToggle }: { group: StageGroup; count: number; collapsed: boolean; onToggle: () => void }) {
  return (
    <tr>
      <th colSpan={COLUMNS} scope="colgroup" className="sticky top-0 z-[1] h-9 border-b bg-muted/72 p-0 text-left font-medium backdrop-blur-sm">
        <button type="button" aria-expanded={!collapsed} onClick={onToggle} className="flex h-9 w-full items-center gap-2 px-4 text-[13px] outline-none focus-visible:bg-accent">
          <ChevronRightIcon aria-hidden className={cn("size-3.5 text-muted-foreground transition-transform duration-150", !collapsed && "rotate-90")} />
          {STAGE_GROUPS[group].label}
          <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
        </button>
      </th>
    </tr>
  );
}

export function JobsList({ groups, collapsed, onToggle, now, nav }: { groups: readonly RowGroup[]; collapsed: ReadonlySet<StageGroup>; onToggle: (group: StageGroup) => void; now: number; nav: JobsNav }) {
  return (
    <table aria-label="Jobs" className="w-full border-collapse text-[13px]">
      {groups.map(({ group, rows }) => (
        <tbody key={group} data-group={group}>
          <GroupHeader group={group} count={rows.length} collapsed={collapsed.has(group)} onToggle={() => onToggle(group)} />
          {collapsed.has(group) ? null : rows.map((row) => <Row key={row.id} row={row} now={now} nav={nav} />)}
        </tbody>
      ))}
    </table>
  );
}

/** The page read rows for one stage group, and the live feed has since moved every one of them out of it. */
export function MovedOutState() {
  const router = useRouter();
  const unfiltered = new URLSearchParams(useSearchParams());
  unfiltered.delete("stage");
  unfiltered.delete("after");
  return (
    <Empty className="m-4 border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <ListIcon />
        </EmptyMedia>
        <EmptyTitle>No jobs match</EmptyTitle>
        <EmptyDescription>Every job on this page moved to another stage while the page was open.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row justify-center gap-2">
        <Button variant="outline" size="sm" onClick={() => router.refresh()}>
          Reload
        </Button>
        <Button variant="ghost" size="sm" render={<JobsLink href={jobsHref(unfiltered, {})} />}>
          Clear the stage filter
        </Button>
      </EmptyContent>
    </Empty>
  );
}
