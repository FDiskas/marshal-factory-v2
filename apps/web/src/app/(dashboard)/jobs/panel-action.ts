"use server";

import { JobId } from "@factory/core";
import type { ReactNode } from "react";
import { requirePrincipal } from "../../../principal";
import { jobPanelContent } from "./job-panel-content";

/** The side panel's body for one job, so walking the list loads only the panel and not the whole page. */
export async function loadJobPanel(job: string): Promise<ReactNode> {
  await requirePrincipal();
  const id = JobId.parse(job);
  return jobPanelContent(id, new Date());
}
