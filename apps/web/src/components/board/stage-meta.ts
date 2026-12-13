import type { Stage } from "@factory/core";

export const STAGE_META: Record<Stage, { label: string; dot: string }> = {
  queued: { label: "Queued", dot: "bg-stage-queued" },
  triage: { label: "Triage", dot: "bg-stage-triage" },
  investigating: { label: "Investigating", dot: "bg-stage-investigating" },
  implementing: { label: "Implementing", dot: "bg-stage-implementing" },
  verifying: { label: "Verifying", dot: "bg-stage-verifying" },
  pr: { label: "PR · CI", dot: "bg-stage-pr" },
  waiting: { label: "Waiting on you", dot: "bg-stage-waiting" },
  merged: { label: "Merged", dot: "bg-stage-merged" },
  failed: { label: "Failed", dot: "bg-stage-failed" },
};
