"use client";

import { COMPUTE_RATE_LIMIT, type ConnectionMethod, HARNESS_IDS, HARNESSES, type HarnessId, MAX_RUNNING_LIMIT, type ProviderId, turnCredentialSource, type WorkspaceSettings } from "@factory/core";
import { startTransition, useActionState, useRef, useState, useSyncExternalStore } from "react";
import { SettingsRow, SettingsRows, SettingsSection, settingsHelpId } from "@/components/kit/settings";
import { kindError, reachable } from "@/components/kit/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { saveSettings, type SettingsState } from "../../app/(dashboard)/settings/actions";

const STATUS: Partial<Record<SettingsState["kind"], string>> = { saved: "Saved.", unchanged: "Nothing changed." };

type Values = { defaultHarness: HarnessId; defaultModel: string; maxRunning: string; computeUsdPerHour: string };
const FIELDS: readonly (keyof Values)[] = ["defaultHarness", "defaultModel", "maxRunning", "computeUsdPerHour"];
/** `values` is null while the form shows the saved row. `revision` counts edits, so a result can tell whether the form changed after it was submitted. */
type Draft = { values: Values | null; revision: number };
type Outcome = { result: SettingsState; revision: number };

const savedValues = (settings: WorkspaceSettings): Values => ({
  defaultHarness: settings.defaultHarness,
  defaultModel: settings.defaultModel ?? "",
  maxRunning: String(settings.maxRunning),
  computeUsdPerHour: String(settings.computeUsdPerHour),
});

// A submit before hydration would fall back to a plain GET with the fields in the URL, so submitting waits for it.
const noSubscribe = () => () => {};
const useHydrated = () => useSyncExternalStore(noSubscribe, () => true, () => false);

export function SettingsForm({ settings, connected }: { settings: WorkspaceSettings; connected: Partial<Record<ProviderId, ConnectionMethod>> }) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [draft, setDraft] = useState<Draft>({ values: null, revision: 0 });
  const revision = useRef(0);
  const hydrated = useHydrated();
  const [outcome, action, pending] = useActionState(
    async (previous: Outcome, form: FormData): Promise<Outcome> => {
      const submitted = revision.current;
      const result = await reachable(saveSettings, kindError)(previous.result, form);
      setRequestId(crypto.randomUUID());
      if (result.kind === "saved" || result.kind === "unchanged") setDraft((current) => (current.revision === submitted ? { values: null, revision: submitted } : current));
      return { result, revision: submitted };
    },
    { result: { kind: "idle" }, revision: 0 },
  );
  const saved = savedValues(settings);
  const shown = draft.values ?? saved;
  const dirty = FIELDS.some((field) => shown[field] !== saved[field]);
  const editedSinceResult = outcome.revision !== draft.revision;
  const edit = (change: Partial<Values>) => {
    revision.current += 1;
    setDraft({ values: { ...shown, ...change }, revision: revision.current });
  };
  const discard = () => {
    revision.current += 1;
    setDraft({ values: null, revision: revision.current });
  };
  const status =
    outcome.result.kind === "error" && !editedSinceResult
      ? { text: outcome.result.message, tone: "text-destructive-foreground" }
      : dirty
        ? { text: "Unsaved changes", tone: "font-medium" }
        : { text: (!editedSinceResult && STATUS[outcome.result.kind]) || "No unsaved changes", tone: "text-muted-foreground" };
  return (
    <form
      method="post"
      aria-label="Settings"
      className="flex flex-col gap-10"
      onSubmit={(event) => {
        // Not `action={action}`: React resets a form after its action, and a controlled select then shows its first-mount option.
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        startTransition(() => action(form));
      }}
    >
      <input type="hidden" name="requestId" value={requestId} />
      <SettingsSection title="Defaults" description="A job filed from an issue runs on the default harness and model. The New job form starts on them.">
        <SettingsRows>
          <SettingsRow label="Default harness" htmlFor="defaultHarness" wide>
            <NativeSelect
              id="defaultHarness"
              name="defaultHarness"
              className="w-full"
              value={shown.defaultHarness}
              onChange={(event) => {
                const next = event.target.value as HarnessId;
                edit({ defaultHarness: next, defaultModel: next === saved.defaultHarness ? saved.defaultModel : "" });
              }}
            >
              {HARNESS_IDS.map((id) => (
                <NativeSelectOption key={id} value={id}>
                  {turnCredentialSource(id, connected[id] ?? null, null) ? HARNESSES[id].label : `${HARNESSES[id].label} (not connected)`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </SettingsRow>
          <SettingsRow label="Default model" htmlFor="defaultModel" wide>
            <NativeSelect id="defaultModel" name="defaultModel" className="w-full" value={shown.defaultModel} onChange={(event) => edit({ defaultModel: event.target.value })}>
              <NativeSelectOption value="">Harness default</NativeSelectOption>
              {HARNESSES[shown.defaultHarness].models.map((model) => (
                <NativeSelectOption key={model.id} value={model.id}>
                  {model.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </SettingsRow>
        </SettingsRows>
      </SettingsSection>
      <SettingsSection title="Capacity and cost">
        <SettingsRows>
          <SettingsRow label="Max running jobs" htmlFor="maxRunning" help="Jobs past this many wait at queued until a running one ends. Lowering it stops no running job.">
            <Input id="maxRunning" aria-describedby={settingsHelpId("maxRunning")} name="maxRunning" type="number" inputMode="numeric" min={1} max={MAX_RUNNING_LIMIT} step={1} required value={shown.maxRunning} onChange={(event) => edit({ maxRunning: event.target.value })} className="w-28 tabular-nums" />
          </SettingsRow>
          <SettingsRow
            label="Compute rate (USD an hour)"
            htmlFor="computeUsdPerHour"
            help="What one sandbox costs per hour awake. Every compute estimate uses it, past jobs included. The default is Render's list price for a 1 CPU / 2 GB sandbox."
          >
            <Input id="computeUsdPerHour" aria-describedby={settingsHelpId("computeUsdPerHour")} name="computeUsdPerHour" type="number" inputMode="decimal" min={0} max={COMPUTE_RATE_LIMIT} step={0.001} required value={shown.computeUsdPerHour} onChange={(event) => edit({ computeUsdPerHour: event.target.value })} className="w-28 tabular-nums" />
          </SettingsRow>
        </SettingsRows>
      </SettingsSection>
      <div data-save-bar={dirty ? "dirty" : "clean"} className="sticky bottom-12 z-10 flex min-h-12 items-center gap-2 rounded-xl border bg-popover py-2 ps-4 pe-2 shadow-lg/5">
        <p role="status" className={cn("min-w-0 flex-1 text-sm", status.tone)}>
          {status.text}
        </p>
        {dirty ? (
          <Button type="button" variant="ghost" className="press" disabled={pending} onClick={discard}>
            Discard
          </Button>
        ) : null}
        <Button type="submit" className="press min-w-16" disabled={pending || !hydrated}>
          {pending ? <Spinner /> : null}
          Save
        </Button>
      </div>
    </form>
  );
}
