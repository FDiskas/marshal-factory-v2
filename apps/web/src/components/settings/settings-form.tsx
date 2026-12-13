"use client";

import { COMPUTE_RATE_LIMIT, type ConnectionMethod, HARNESS_IDS, HARNESSES, type HarnessId, MAX_RUNNING_LIMIT, type ProviderId, turnCredentialSource, type WorkspaceSettings } from "@factory/core";
import { useActionState, useRef, useState } from "react";
import { FormError } from "@/components/form-error";
import { SettingsRow, SettingsRows, SettingsSection } from "@/components/kit/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { saveSettings, type SettingsState } from "../../app/(dashboard)/settings/actions";

const STATUS: Partial<Record<SettingsState["kind"], string>> = { saved: "Saved.", unchanged: "Nothing changed." };

const FIELDS = ["defaultHarness", "defaultModel", "maxRunning", "computeUsdPerHour"] as const;
type Values = Record<(typeof FIELDS)[number], string>;

const savedValues = (settings: WorkspaceSettings): Values => ({
  defaultHarness: settings.defaultHarness,
  defaultModel: settings.defaultModel ?? "",
  maxRunning: String(settings.maxRunning),
  computeUsdPerHour: String(settings.computeUsdPerHour),
});

const valuesOf = (form: HTMLFormElement): Values => {
  const data = new FormData(form);
  return Object.fromEntries(FIELDS.map((field) => [field, String(data.get(field) ?? "")])) as Values;
};

export function SettingsForm({ settings, connected }: { settings: WorkspaceSettings; connected: Partial<Record<ProviderId, ConnectionMethod>> }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [harness, setHarness] = useState<HarnessId>(settings.defaultHarness);
  const [edited, setEdited] = useState<Values | null>(null);
  const [state, action, pending] = useActionState(async (previous: SettingsState, form: FormData) => {
    const next = await saveSettings(previous, form);
    setRequestId(crypto.randomUUID());
    setEdited(null);
    return next;
  }, { kind: "idle" });
  const saved = savedValues(settings);
  const dirty = edited !== null && FIELDS.some((field) => edited[field] !== saved[field]);
  const discard = () => {
    formRef.current?.reset();
    setHarness(settings.defaultHarness);
    setEdited(null);
  };
  return (
    <form ref={formRef} action={action} aria-label="Settings" className="flex flex-col gap-10" onChange={(event) => setEdited(valuesOf(event.currentTarget))}>
      <input type="hidden" name="requestId" value={requestId} />
      <SettingsSection title="Defaults" description="A job filed from an issue runs on the default harness and model. The New job form starts on them.">
        <SettingsRows>
          <SettingsRow label="Default harness" htmlFor="defaultHarness" wide>
            <NativeSelect id="defaultHarness" name="defaultHarness" className="w-full" value={harness} onChange={(event) => setHarness(event.target.value as HarnessId)}>
              {HARNESS_IDS.map((id) => (
                <NativeSelectOption key={id} value={id}>
                  {turnCredentialSource(id, connected[id] ?? null, null) ? HARNESSES[id].label : `${HARNESSES[id].label} (not connected)`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </SettingsRow>
          <SettingsRow label="Default model" htmlFor="defaultModel" wide>
            <NativeSelect key={`${harness}:${settings.defaultModel}`} id="defaultModel" name="defaultModel" className="w-full" defaultValue={harness === settings.defaultHarness ? (settings.defaultModel ?? "") : ""}>
              <NativeSelectOption value="">Harness default</NativeSelectOption>
              {HARNESSES[harness].models.map((model) => (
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
            <Input id="maxRunning" name="maxRunning" type="number" inputMode="numeric" min={1} max={MAX_RUNNING_LIMIT} step={1} required defaultValue={settings.maxRunning} className="w-28 tabular-nums" />
          </SettingsRow>
          <SettingsRow
            label="Compute rate (USD an hour)"
            htmlFor="computeUsdPerHour"
            help="What one sandbox costs per hour awake. Every compute estimate uses it, past jobs included. The default is Render's list price for a 1 CPU / 2 GB sandbox."
          >
            <Input id="computeUsdPerHour" name="computeUsdPerHour" type="number" inputMode="decimal" min={0} max={COMPUTE_RATE_LIMIT} step={0.001} required defaultValue={settings.computeUsdPerHour} className="w-28 tabular-nums" />
          </SettingsRow>
        </SettingsRows>
      </SettingsSection>
      <div data-save-bar={dirty ? "dirty" : "clean"} className="sticky bottom-12 z-10 flex min-h-12 items-center gap-2 rounded-xl border bg-popover py-2 ps-4 pe-2 shadow-lg/5">
        <div className="min-w-0 flex-1 text-sm">
          {state.kind === "error" && !dirty ? (
            <FormError>{state.message}</FormError>
          ) : dirty ? (
            <span aria-live="polite" className="font-medium">
              Unsaved changes
            </span>
          ) : STATUS[state.kind] ? (
            <span role="status" className="text-muted-foreground">
              {STATUS[state.kind]}
            </span>
          ) : (
            <span className="text-muted-foreground">No unsaved changes</span>
          )}
        </div>
        {dirty ? (
          <Button type="button" variant="ghost" size="sm" className="press" disabled={pending} onClick={discard}>
            Discard
          </Button>
        ) : null}
        <Button type="submit" size="sm" className="press min-w-16" disabled={pending}>
          {pending ? <Spinner /> : null}
          Save
        </Button>
      </div>
    </form>
  );
}
