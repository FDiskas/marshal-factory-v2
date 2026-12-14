"use client";

import { FileDiffIcon, FolderTreeIcon, HistoryIcon, ListIcon, type LucideIcon, TerminalIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Tabs, TabsPanel, TabsList, TabsTab } from "@/components/ui/tabs";
import { DiffTab } from "./diff";
import { FilesTab } from "./files";
import type { ReviewHeading } from "./review/review-header";
import { JOB_TABS, type JobTab, jobTabOf } from "./job-tab";
import type { JobView } from "../../live/timeline";

const TAB: Record<JobTab, { label: string; icon: LucideIcon }> = {
  timeline: { label: "Timeline", icon: ListIcon },
  diff: { label: "Diff", icon: FileDiffIcon },
  files: { label: "Files", icon: FolderTreeIcon },
  command: { label: "Command", icon: TerminalIcon },
  activity: { label: "Activity", icon: HistoryIcon },
};

interface JobTabsProps {
  job: string;
  view: JobView;
  tab: JobTab;
  onTab: (tab: JobTab) => void;
  timeline: ReactNode;
  command: ReactNode;
  activity: ReactNode;
  /** The Diff tab's header. The Diff tab owns the page, so its header renders above the tab bar. */
  diffHeading?: ReviewHeading;
}

export function JobTabs({ job, view, tab, onTab, timeline, command, activity, diffHeading }: JobTabsProps) {
  const diff = tab === "diff";
  const wide = diff || tab === "timeline";
  const [headerSlot, setHeaderSlot] = useState<HTMLDivElement | null>(null);
  return (
    <Tabs value={tab} onValueChange={(value) => onTab(jobTabOf(value))} className={wide ? "gap-0" : "gap-3"}>
      <div ref={setHeaderSlot} className={diff ? "@container" : "hidden"} />
      <div className={wide ? "border-b px-2 @3xl:px-3" : undefined}>
        <TabsList variant="underline" className={wide ? "w-full justify-start" : "w-full justify-start border-b"}>
          {JOB_TABS.map((value) => {
            const { label, icon: Icon } = TAB[value];
            return (
              <TabsTab key={value} value={value} className="flex-none px-2.5 text-[13px] sm:text-[13px]">
                <Icon aria-hidden />
                <span className="sr-only @md:not-sr-only">{label}</span>
              </TabsTab>
            );
          })}
        </TabsList>
      </div>
      <TabsPanel className="focus-ring-inset rounded-md" value="timeline" keepMounted>
        {timeline}
      </TabsPanel>
      <TabsPanel className="focus-ring-inset rounded-md" value="diff">
        {diff ? <DiffTab job={job} view={view} heading={diffHeading} headerSlot={headerSlot} /> : null}
      </TabsPanel>
      <TabsPanel className="focus-ring-inset rounded-md" value="files">
        {tab === "files" ? <FilesTab job={job} /> : null}
      </TabsPanel>
      <TabsPanel className="focus-ring-inset rounded-md" value="command" keepMounted>
        {command}
      </TabsPanel>
      <TabsPanel className="focus-ring-inset rounded-md" value="activity">{activity}</TabsPanel>
    </Tabs>
  );
}
