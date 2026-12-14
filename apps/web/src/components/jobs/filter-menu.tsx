import { HARNESS_IDS, HARNESSES, harnessLabel, modelLabel, PERIOD_PRESETS, SOURCES, STAGE_GROUPS, type StageGroup } from "@factory/core";
import { FilterSelect, PeriodFields } from "@/components/list-filters";
import { Button } from "@/components/ui/button";
import { NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import type { PeriodChoice } from "../../list-query";
import { FilterPopover } from "./filter-popover";
import { jobsHref, type JobsLocation } from "./jobs-url";
import { JobsLink, OpenJobField } from "./keep-job";

/** Filters the board has no field for. Its form carries them along, so Apply and Clear on the board keep them for the list. */
const LIST_ONLY = ["stage", "source", "period", "from", "to"] as const;
const BOARD = ["repo", "harness", "model"] as const;

const SOURCE_LABEL: Record<(typeof SOURCES)[number], string> = { dashboard: "Dashboard", github: "GitHub", linear: "Linear", slack: "Slack", onboarding: "Onboarding" };

/** The header's crumb after Jobs: what the filters on screen narrow the jobs to, or All. */
export function filterScope(read: URLSearchParams, layout: JobsLocation["layout"]): string {
  const value = (key: string) => read.get(key);
  const list = layout === "list";
  const stage = value("stage");
  const model = value("model");
  const source = value("source") as (typeof SOURCES)[number] | null;
  const period = value("period");
  const harness = value("harness");
  const [from, to] = [value("from"), value("to")];
  const parts = [
    list && stage ? STAGE_GROUPS[stage as StageGroup].label : null,
    value("repo"),
    harness ? harnessLabel(harness) : null,
    model ? (model === "default" ? "Default model" : modelLabel(model)) : null,
    list && source ? SOURCE_LABEL[source] : null,
    list && period ? (period !== "custom" ? PERIOD_PRESETS[period as keyof typeof PERIOD_PRESETS].label : from && to ? `${from} to ${to}` : null) : null,
  ].filter((part) => part !== null);
  return parts.length > 0 ? parts.join(" · ") : "All";
}

/**
 * The filters the page applies, one entry each. A custom period applies only with both days, as in `jobsViewOf`, and its
 * from and to count as part of it.
 */
export function appliedFilters(read: URLSearchParams, layout: JobsLocation["layout"]): string[] {
  if (layout !== "list") return BOARD.filter((key) => read.has(key));
  const customApplies = read.has("from") && read.has("to");
  return [...read.keys()].filter((key) => key !== "from" && key !== "to" && !(key === "period" && read.get(key) === "custom" && !customApplies));
}

/**
 * The header's funnel opens a plain GET form, so the filters live in the URL. The board's cards carry no source or claim
 * time, so the board filters on repository, agent and model only.
 */
export function FilterMenu({ location, read, choice, repos }: { location: JobsLocation; read: URLSearchParams; choice: PeriodChoice; repos: readonly string[] }) {
  const value = (key: string) => read.get(key) ?? "";
  const list = location.layout === "list";
  const kept = list ? [] : LIST_ONLY.flatMap((key) => (read.has(key) ? [[key, value(key)]] : []));
  const applied = appliedFilters(read, location.layout);
  return (
    <FilterPopover active={applied.length}>
      <form action="/jobs" aria-label="Filters" className="flex flex-col gap-2">
        {list ? null : <input type="hidden" name="view" value={location.layout} />}
        {kept.map(([key, held]) => (
          <input key={key} type="hidden" name={key} value={held} />
        ))}
        <OpenJobField />
        {list ? (
          <FilterSelect name="stage" label="Stage" value={value("stage")} inline>
            <NativeSelectOption value="">Any stage</NativeSelectOption>
            {Object.entries(STAGE_GROUPS).map(([id, { label }]) => (
              <NativeSelectOption key={id} value={id}>
                {label}
              </NativeSelectOption>
            ))}
          </FilterSelect>
        ) : null}
        <FilterSelect name="repo" label="Repository" value={value("repo")} inline>
          <NativeSelectOption value="">Any repository</NativeSelectOption>
          {repos.map((repo) => (
            <NativeSelectOption key={repo} value={repo}>
              {repo}
            </NativeSelectOption>
          ))}
        </FilterSelect>
        <FilterSelect name="harness" label="Harness" value={value("harness")} inline>
          <NativeSelectOption value="">Any harness</NativeSelectOption>
          {HARNESS_IDS.map((id) => (
            <NativeSelectOption key={id} value={id}>
              {HARNESSES[id].label}
            </NativeSelectOption>
          ))}
        </FilterSelect>
        <FilterSelect name="model" label="Model" value={value("model")} inline>
          <NativeSelectOption value="">Any model</NativeSelectOption>
          <NativeSelectOption value="default">The harness&apos;s default</NativeSelectOption>
          {HARNESS_IDS.filter((id) => HARNESSES[id].models.length > 0).map((id) => (
            <NativeSelectOptGroup key={id} label={HARNESSES[id].label}>
              {HARNESSES[id].models.map((model) => (
                <NativeSelectOption key={model.id} value={model.id}>
                  {model.label}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          ))}
        </FilterSelect>
        {list ? (
          <>
            <FilterSelect name="source" label="Source" value={value("source")} inline>
              <NativeSelectOption value="">Any source</NativeSelectOption>
              {SOURCES.map((source) => (
                <NativeSelectOption key={source} value={source}>
                  {SOURCE_LABEL[source]}
                </NativeSelectOption>
              ))}
            </FilterSelect>
            <PeriodFields choice={choice} from={read.get("from") ?? undefined} to={read.get("to") ?? undefined} all="Any time" inline />
          </>
        ) : (
          <p className="text-muted-foreground text-xs">Stage, source and period filter the list only.</p>
        )}
        <div className="-mx-4 mt-2 -mb-4 flex items-center justify-end gap-1 border-t px-4 py-2.5">
          {applied.length > 0 ? (
            <Button variant="ghost" size="sm" render={<JobsLink href={jobsHref(new URLSearchParams(kept), { layout: location.layout })} />}>
              Clear
            </Button>
          ) : null}
          <Button type="submit" size="sm">
            Apply
          </Button>
        </div>
      </form>
    </FilterPopover>
  );
}
