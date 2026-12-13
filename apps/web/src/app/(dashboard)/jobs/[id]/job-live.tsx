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
    // Rows are not the only growth: the working loader and expanding rows add height without a new newest key.
    let height = document.documentElement.scrollHeight;
    const grew = new ResizeObserver(() => {
      const next = document.documentElement.scrollHeight;
      const taller = next > height;
      height = next;
      if (taller && follow.current && atBottom.current) window.scrollTo({ top: next });
    });
    grew.observe(document.body);
    return () => {
      window.removeEventListener("scroll", onScroll);
      grew.disconnect();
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

export function JobLive({ job, initial, initialTab, readAt }: { job: string; initial: JobView; initialTab: JobTab; readAt: number }) {
  const { view, status, lastInitialKey, loadOlder } = useJobFeed(job, initial);
  const [tab, setTab] = useTab(initialTab);
  useFollowBottom(view.items.at(-1)?.key ?? "", tab === "timeline");
  return <JobDetail job={job} view={view} status={status} lastInitialKey={lastInitialKey} loadOlder={loadOlder} tab={tab} onTab={setTab} readAt={readAt} />;
}
