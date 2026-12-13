"use client";

import { FileDiffIcon, FolderTreeIcon, HistoryIcon, ListIcon, type LucideIcon, TerminalIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Tabs, TabsPanel, TabsList, TabsTab } from "@/components/ui/tabs";
import { DiffTab } from "./diff";
import { FilesTab } from "./files";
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
}

export function JobTabs({ job, view, tab, onTab, timeline, command, activity }: JobTabsProps) {
  return (
    <Tabs value={tab} onValueChange={(value) => onTab(jobTabOf(value))} className="gap-3">
      <TabsList variant="underline" className="w-full justify-start border-b">
        {JOB_TABS.map((value) => {
          const { label, icon: Icon } = TAB[value];
          return (
            <TabsTab key={value} value={value} className="flex-none px-2.5 text-[13px] sm:text-[13px]">
              <Icon aria-hidden />
              <span className="sr-only @sm:not-sr-only">{label}</span>
            </TabsTab>
          );
        })}
      </TabsList>
      <TabsPanel value="timeline" keepMounted className="flex flex-col gap-4">
        {timeline}
      </TabsPanel>
      <TabsPanel value="diff">
        {tab === "diff" ? <DiffTab job={job} view={view} /> : null}
      </TabsPanel>
      <TabsPanel value="files">
        {tab === "files" ? <FilesTab job={job} /> : null}
      </TabsPanel>
      <TabsPanel value="command" keepMounted>
        {command}
      </TabsPanel>
      <TabsPanel value="activity">{activity}</TabsPanel>
    </Tabs>
  );
}
