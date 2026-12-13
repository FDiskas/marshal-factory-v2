import { JobId } from "@factory/core";

export type JobsLayout = "list" | "board";

/** Where /jobs is: which layout, and which job the side panel holds. Both live in the query so a link or a reload lands in the same place. */
export interface JobsLocation {
  layout: JobsLayout;
  job: JobId | null;
}

type Search = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

export function jobsLocationOf(search: Search): JobsLocation {
  const job = JobId.safeParse(first(search.job));
  return { layout: first(search.view) === "board" ? "board" : "list", job: job.success ? job.data : null };
}

/** The /jobs URL with `change` applied to `current`; the list layout and a closed panel leave their parameter out. */
export function jobsHref(current: URLSearchParams, change: { layout?: JobsLayout; job?: string | null }): string {
  const params = new URLSearchParams(current);
  if (change.layout !== undefined) {
    if (change.layout === "list") params.delete("view");
    else params.set("view", change.layout);
    params.delete("after");
  }
  if (change.job !== undefined) {
    if (change.job === null) params.delete("job");
    else params.set("job", change.job);
  }
  const query = params.toString();
  return query ? `/jobs?${query}` : "/jobs";
}
