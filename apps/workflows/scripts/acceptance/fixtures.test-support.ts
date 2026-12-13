import { JobId } from "@factory/core";
import type { Snapshot } from "./expect";
import type { PullView, RepoSnapshot } from "./github";
import type { JobView } from "./ops";

export const JOB = JobId.parse("dashboard:2f6c1f0e-7f53-4c55-9a43-0d6a3f3c1a01");

export function jobView(over: Partial<JobView> = {}): JobView {
  return { job: JOB, stage: "implementing", attempt: 1, question: null, pr: { number: null, state: "none", head: null }, turns: [], controls: [], ...over };
}

export const pull = (over: Partial<PullView> & Pick<PullView, "number" | "head">): PullView => ({ title: `PR ${over.number}`, body: "", state: "open", merged: false, ...over });

export const repo = (over: Partial<RepoSnapshot> = {}): RepoSnapshot => ({ pulls: [], comments: {}, files: {}, ...over });

export const snap = (over: Partial<Snapshot> = {}): Snapshot => ({ job: null, takeover: null, command: null, repo: null, ...over });
