"use client";

import { awakeSeconds, jobPath, STAGE_GROUPS, type StageGroup } from "@factory/core";
import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { STAGE_META } from "@/components/board/stage-meta";
import { shortAge } from "@/components/home/home-model";
import { Spend } from "@/components/spend";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import type { ListRow, RowGroup } from "./jobs-model";
import { type JobsNav, openOnPlainClick } from "./jobs-nav";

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
      <td className="ps-4 pe-0">
        <span aria-label={STAGE_META[row.stage].label} title={STAGE_META[row.stage].label} className={cn("block size-2 rounded-full", STAGE_META[row.stage].dot, row.live && "animate-pulse motion-reduce:animate-none")} />
      </td>
      <td className="hidden truncate px-2 font-mono text-xs text-muted-foreground @xl:table-cell">{row.key}</td>
      <td data-title className="truncate px-2 font-medium">
        <Link href={jobPath(row.id)} title={row.title} onClick={(event) => openOnPlainClick(event, open)} className="outline-none focus-visible:underline">
          {row.title}
        </Link>
      </td>
      <td className="px-2">
        <Status row={row} />
      </td>
      <td className="hidden truncate px-2 font-mono text-xs text-muted-foreground @6xl:table-cell">{row.repo}</td>
      <td className="hidden px-2 @4xl:table-cell">
        <Badge variant="outline" className="max-w-full font-normal text-muted-foreground">
          <span className="truncate">{row.agent}</span>
        </Badge>
      </td>
      <td className="hidden truncate px-2 text-right font-mono text-xs text-muted-foreground @3xl:table-cell">
        <Spend model={row.spend.model} computeSeconds={awakeSeconds(row.spend.awake, now)} />
      </td>
      <td className="pe-4 ps-2 text-right text-xs text-muted-foreground tabular-nums" title={`Last activity ${row.lastActivityAt.toISOString().slice(0, 16).replace("T", " ")} UTC`}>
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
    <table aria-label="Jobs" className="w-full table-fixed border-collapse text-[13px]">
      <colgroup>
        <col className="w-8" />
        <col className="hidden w-24 @xl:table-column" />
        <col />
        <col className="w-36" />
        <col className="hidden w-44 @6xl:table-column" />
        <col className="hidden w-48 @4xl:table-column" />
        <col className="hidden w-36 @3xl:table-column" />
        <col className="w-14" />
      </colgroup>
      {groups.map(({ group, rows }) => (
        <tbody key={group} data-group={group}>
          <GroupHeader group={group} count={rows.length} collapsed={collapsed.has(group)} onToggle={() => onToggle(group)} />
          {collapsed.has(group) ? null : rows.map((row) => <Row key={row.id} row={row} now={now} nav={nav} />)}
        </tbody>
      ))}
    </table>
  );
}
