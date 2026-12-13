"use client";

import { type JobId, jobPath, type Stage, type StageGroup } from "@factory/core";
import { useRouter } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useOptimistic, useRef, useState, useTransition } from "react";
import { Board } from "@/components/board/board";
import { insideLayer, isTyping, useListKeys } from "@/components/kit/use-list-keys";
import { cn } from "@/lib/utils";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { JobPanel } from "./job-panel";
import { JobsList } from "./jobs-list";
import { type BoardFilter, boardColumnsOf, groupRows, type ListedJob, listRowOf, shownCards } from "./jobs-model";
import type { JobsNav } from "./jobs-nav";
import { jobsHref, type JobsLayout } from "./jobs-url";

interface WorkspaceProps {
  layout: JobsLayout;
  /** The page's query string, filters and cursor included, that panel links keep. */
  query: string;
  jobs: readonly ListedJob[];
  boardFilter: BoardFilter;
  /** The job the URL opens in the panel, and the server's render of it. */
  selected: JobId | null;
  panel: ReactNode;
  filterBar: ReactNode;
  /** Shown under the list: the pager, or the empty state when no job matches. */
  listFooter: ReactNode;
}

const toggled = <T,>(set: ReadonlySet<T>, item: T) => {
  const next = new Set(set);
  if (next.has(item)) next.delete(item);
  else next.add(item);
  return next;
};

function usePanelKeys(job: JobId | null, fullScreen: (job: JobId) => void) {
  useEffect(() => {
    if (job === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || isTyping(event.target) || insideLayer(event.target)) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.key.toLowerCase() !== "f") return;
      event.preventDefault();
      fullScreen(job);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [job, fullScreen]);
}

export function JobsWorkspace({ layout, query, jobs, boardFilter, selected, panel, filterBar, listFooter }: WorkspaceProps) {
  const router = useRouter();
  const { cards, readAt } = useBoard();
  const now = useNow() ?? readAt;
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(selected);
  const params = useMemo(() => new URLSearchParams(query), [query]);

  const go = useCallback(
    (job: JobId | null, history: "push" | "replace") =>
      startTransition(() => {
        setShown(job);
        router[history](jobsHref(params, { job }), { scroll: false });
      }),
    [params, router, setShown],
  );
  const fullScreen = useCallback((job: JobId) => router.push(jobPath(job)), [router]);
  usePanelKeys(shown, fullScreen);

  const [collapsed, setCollapsed] = useState<ReadonlySet<StageGroup>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<Stage>>(new Set());
  const byId = useMemo(() => new Map(cards.map((card) => [card.id, card])), [cards]);
  const groups = groupRows(jobs.map((job) => listRowOf(job, byId.get(job.id))));
  const ids =
    layout === "list"
      ? groups.filter((g) => !collapsed.has(g.group)).flatMap((g) => g.rows.map((row) => row.id))
      : boardColumnsOf(cards, boardFilter).flatMap((column) => shownCards(column, expanded).cards.map((card) => card.id));

  const close = useCallback(() => go(null, "replace"), [go]);
  const open = useCallback((job: JobId) => go(job, shown === null ? "push" : "replace"), [go, shown]);
  const { activeId, setActiveId, getItemProps } = useListKeys({ ids, onOpen: open, onEscape: shown === null ? undefined : close, initialActiveId: selected });

  useEffect(() => {
    if (selected !== null) setActiveId(selected);
  }, [selected, setActiveId]);

  // J and K walk the list; while the panel is open it follows the walk.
  const walked = useRef(activeId);
  useEffect(() => {
    if (activeId === walked.current) return;
    walked.current = activeId;
    if (shown !== null && activeId !== null && activeId !== shown) go(activeId, "replace");
  }, [activeId, shown, go]);

  const nav: JobsNav = {
    selected: shown,
    open: (job) => {
      setActiveId(job);
      open(job);
    },
    itemProps: getItemProps,
  };

  // Page pads its main; this page runs edge to edge and fills the window between the h-11 header and h-10 footer bands.
  return (
    <div className={cn("-mx-4 -my-8 grid h-[calc(100dvh-5.25rem)] min-h-0", shown !== null && "md:grid-cols-[minmax(0,1fr)_min(600px,46%)]")}>
      <div className="flex min-h-0 min-w-0 flex-col">
        {filterBar}
        {layout === "list" ? (
          <div className="@container min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
            {groups.length > 0 ? <JobsList groups={groups} collapsed={collapsed} onToggle={(group) => setCollapsed((s) => toggled(s, group))} now={now} nav={nav} /> : null}
            {listFooter}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <Board filter={boardFilter} nav={nav} expansion={{ expanded, onExpand: (stage) => setExpanded((s) => new Set(s).add(stage)) }} />
          </div>
        )}
      </div>
      {shown !== null ? <JobPanel job={shown} jobKey={byId.get(shown)?.key ?? null} content={selected === null ? null : panel} pending={pending} onClose={close} /> : null}
    </div>
  );
}

