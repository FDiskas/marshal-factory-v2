"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { JobDetail } from "@/components/job/job-detail";
import type { JobTab } from "@/components/job/job-tab";
import type { JobView } from "../../../../live/timeline";
import { useJobFeed } from "../../../../live/use-job-feed";

function useFollowBottom(newest: string, following: boolean) {
  const atBottom = useRef(true);
  const place = useRef(0);
  const follow = useRef(following);
  useLayoutEffect(() => {
    follow.current = following;
    if (following) window.scrollTo({ top: atBottom.current ? document.documentElement.scrollHeight : place.current });
  }, [following]);
  useEffect(() => {
    const onScroll = () => {
      if (!follow.current) return;
      atBottom.current = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120;
      place.current = window.scrollY;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    // Following means staying pinned through any layout change, not only new rows: the working loader, an expanding row
    // or a resized window. atBottom only turns false when the reader scrolls up, so a reader who left the bottom stays put.
    const pin = () => {
      if (follow.current && atBottom.current) window.scrollTo({ top: document.documentElement.scrollHeight });
    };
    const resized = new ResizeObserver(pin);
    resized.observe(document.body);
    window.addEventListener("resize", pin);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", pin);
      resized.disconnect();
    };
  }, []);
  useLayoutEffect(() => {
    if (follow.current && atBottom.current) window.scrollTo({ top: document.documentElement.scrollHeight });
  }, [newest]);
}

function useTab(initial: JobTab): [JobTab, (tab: JobTab) => void] {
  const [tab, setTab] = useState(initial);
  const choose = useCallback((next: JobTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "timeline") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(window.history.state, "", url);
  }, []);
  return [tab, choose];
}

const PAGE_FRAME = "mx-auto flex w-full max-w-3xl flex-col px-4 py-8";
/** The review spans the page and sticks its toolbar and tree under the page header (h-11) and above the footer (h-10). */
const DIFF_FRAME = "flex w-full flex-col [--review-bottom:2.5rem] [--review-top:2.75rem]";
const TIMELINE_FRAME = "flex w-full flex-col";

export function JobLive({ job, initial, initialTab, readAt }: { job: string; initial: JobView; initialTab: JobTab; readAt: number }) {
  const { view, status, lastInitialKey, loadOlder } = useJobFeed(job, initial);
  const [tab, setTab] = useTab(initialTab);
  useFollowBottom(view.items.at(-1)?.key ?? "", tab === "timeline");
  return (
    <div className={tab === "diff" ? DIFF_FRAME : tab === "timeline" ? TIMELINE_FRAME : PAGE_FRAME}>
      <JobDetail job={job} view={view} status={status} lastInitialKey={lastInitialKey} loadOlder={loadOlder} tab={tab} onTab={setTab} readAt={readAt} />
    </div>
  );
}
