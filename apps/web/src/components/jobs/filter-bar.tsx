import { HARNESS_IDS, HARNESSES, SOURCES, STAGE_GROUPS } from "@factory/core";
import Link from "next/link";
import { FilterSelect, PeriodFields } from "@/components/list-filters";
import { Button } from "@/components/ui/button";
import { NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import type { PeriodChoice } from "../../list-query";
import { jobsHref, type JobsLocation } from "./jobs-url";

const SOURCE_LABEL: Record<(typeof SOURCES)[number], string> = { dashboard: "Dashboard", github: "GitHub", linear: "Linear", slack: "Slack", onboarding: "Onboarding" };

/**
 * A plain GET form, so the filters live in the URL. The board's cards carry no model, source or
 * claim time, so the board filters on repository and agent only.
 */
export function FilterBar({ location, read, choice, repos }: { location: JobsLocation; read: URLSearchParams; choice: PeriodChoice; repos: readonly string[] }) {
  const value = (key: string) => read.get(key) ?? "";
  const list = location.layout === "list";
  return (
    <form action="/jobs" aria-label="Filters" className="flex min-h-11 shrink-0 items-center gap-2 overflow-x-auto border-b px-4 py-2 [scrollbar-width:none] md:flex-wrap md:overflow-visible">
      {list ? null : <input type="hidden" name="view" value={location.layout} />}
      {location.job ? <input type="hidden" name="job" value={location.job} /> : null}
      {list ? (
        <FilterSelect name="stage" label="Stage" value={value("stage")} compact>
          <NativeSelectOption value="">Any stage</NativeSelectOption>
          {Object.entries(STAGE_GROUPS).map(([id, { label }]) => (
            <NativeSelectOption key={id} value={id}>
              {label}
            </NativeSelectOption>
          ))}
        </FilterSelect>
      ) : null}
      <FilterSelect name="repo" label="Repository" value={value("repo")} compact>
        <NativeSelectOption value="">Any repository</NativeSelectOption>
        {repos.map((repo) => (
          <NativeSelectOption key={repo} value={repo}>
            {repo}
          </NativeSelectOption>
        ))}
      </FilterSelect>
      <FilterSelect name="harness" label="Agent" value={value("harness")} compact>
        <NativeSelectOption value="">Any agent</NativeSelectOption>
        {HARNESS_IDS.map((id) => (
          <NativeSelectOption key={id} value={id}>
            {HARNESSES[id].label}
          </NativeSelectOption>
        ))}
      </FilterSelect>
      {list ? (
        <>
          <FilterSelect name="model" label="Model" value={value("model")} compact>
            <NativeSelectOption value="">Any model</NativeSelectOption>
            <NativeSelectOption value="default">The agent&apos;s default</NativeSelectOption>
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
          <FilterSelect name="source" label="Source" value={value("source")} compact>
            <NativeSelectOption value="">Any source</NativeSelectOption>
            {SOURCES.map((source) => (
              <NativeSelectOption key={source} value={source}>
                {SOURCE_LABEL[source]}
              </NativeSelectOption>
            ))}
          </FilterSelect>
          <PeriodFields choice={choice} from={read.get("from") ?? undefined} to={read.get("to") ?? undefined} all="Any time" compact />
        </>
      ) : null}
      <div className="flex shrink-0 items-center gap-1">
        <Button type="submit" size="sm" variant="outline">
          Apply
        </Button>
        {read.size > 0 ? (
          <Button variant="ghost" size="sm" render={<Link href={jobsHref(new URLSearchParams(), { layout: location.layout, job: location.job })} />}>
            Clear
          </Button>
        ) : null}
      </div>
    </form>
  );
}
