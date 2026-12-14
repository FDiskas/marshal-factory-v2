"use client";

import { AUTONOMY_LABEL, AUTONOMY_LEVELS, type Autonomy, BUGBOT_WAIT_MS, HARNESS_IDS, HARNESSES, type HarnessId, MAX_RUNNING_LIMIT, type RepoPolicy } from "@factory/core";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { FormError } from "@/components/form-error";
import { refusalProps, useFocusRefused } from "@/components/kit/field-refusal";
import { kindError, useFormAction } from "@/components/kit/use-form-action";
import { useLeaveGuard } from "@/components/kit/use-leave-guard";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { type RepoPolicyState, saveRepoPolicy } from "../../app/(dashboard)/repos/policy-action";

const STATUS: Partial<Record<RepoPolicyState["kind"], string>> = { saved: "Saved.", unchanged: "Nothing changed." };
const STALE = "Not saved: this policy changed in another tab. Reload to see it, then make your change again.";

/** `basedOn` is the policy revision the save was sent from, null for a request that never reached the factory. */
type Sent = { result: RepoPolicyState; basedOn: number | null };

const AUTONOMY_HINT: Record<Autonomy, string> = {
  auto: "The factory merges a PR once nothing blocks it.",
  trial: "The factory says when it would merge, and you press Merge.",
  off: "The factory never merges on its own and hands every PR to you.",
};

const FIELDS = ["autonomy", "maxRunning", "defaultHarness", "defaultModel"] as const;

/** The form's values in one comparable string, so dirty is a plain comparison with the saved policy. */
const shownValues = (form: HTMLFormElement): string => {
  const value = (name: string) => (form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | null)?.value ?? "";
  const bugbot = form.elements.namedItem("requireBugbot") as HTMLInputElement | null;
  return JSON.stringify([...FIELDS.map(value), Boolean(bugbot?.checked)]);
};

const savedValues = (policy: RepoPolicy): string => JSON.stringify([policy.autonomy, String(policy.maxRunning ?? ""), policy.defaultHarness ?? "", policy.defaultModel ?? "", policy.requireBugbot]);

/**
 * The fields are read-only while a save runs, so the policy the save returns never wipes an edit made meanwhile.
 *
 * `connected` names the harnesses with a credential: a default on any other would fail every job from an issue. The form
 * follows General's save pattern: it says when it has unsaved changes, asks before they are left, and its Save turns
 * primary only then. A refusal shows once, under the field it is about.
 *
 * `revision` is the policy revision the page loaded. The form keeps the revision together with the values it shows. A
 * newer one from a refresh (a secret save, a recipe read) is taken while there are no unsaved edits, or when the fields
 * already show the newer policy; the form's own save adopts the policy and revision the save returns. Either way the
 * fields start over from them. A save sends the kept revision, so a tab that missed a change made in another tab is
 * refused instead of undoing it. Reload shows the policy as it now is, in place of the refused edits.
 */
export function RepoPolicyForm({
  repo,
  policy,
  revision,
  connected,
  save = saveRepoPolicy,
}: {
  repo: string;
  policy: RepoPolicy;
  revision: number;
  connected: readonly HarnessId[];
  /** The server action; a test passes a fake. */
  save?: typeof saveRepoPolicy;
}) {
  const id = useId();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  /** What the fields were filled from. `fresh` counts fillings, and keys the fields so each one starts from `policy`. */
  const [loaded, setLoaded] = useState({ policy, revision, fresh: 0 });
  const [autonomy, setAutonomy] = useState<Autonomy>(policy.autonomy);
  const [harness, setHarness] = useState<HarnessId | "">(policy.defaultHarness ?? "");
  const [shown, setShown] = useState(() => savedValues(policy));
  const fill = (next: RepoPolicy, nextRevision: number) => {
    setLoaded((current) => ({ policy: next, revision: nextRevision, fresh: current.fresh + 1 }));
    setAutonomy(next.autonomy);
    setHarness(next.defaultHarness ?? "");
    setShown(savedValues(next));
  };
  const { state: sent, pending, form } = useFormAction(
    async (previous: Sent, data: FormData): Promise<Sent> => {
      const result = await save(previous.result, data);
      setRequestId(crypto.randomUUID());
      // The save says what it wrote and at which revision, so the fields start over from exactly that.
      if (result.kind === "saved" || result.kind === "unchanged") fill(result.policy, result.revision);
      return { result, basedOn: Number(data.get("revision")) };
    },
    { result: { kind: "idle" }, basedOn: revision },
    (message) => ({ result: kindError<RepoPolicyState>(message), basedOn: null }),
  );
  const saved = savedValues(loaded.policy);
  const dirty = shown !== saved;
  // A refresh loses nothing when the fields have no unsaved edits, or already show exactly the newer policy, so the form
  // takes that policy and its revision and is clean again.
  if (revision > loaded.revision && !pending && (!dirty || shown === savedValues(policy))) fill(policy, revision);
  // A stale refusal is about the filling it was sent from; once the fields start over it no longer applies.
  const state: RepoPolicyState = sent.result.kind === "stale" && sent.basedOn !== loaded.revision ? { kind: "idle" } : sent.result;
  useFocusRefused(formRef, state);
  const remeasure = () => {
    if (formRef.current) setShown(shownValues(formRef.current));
  };
  // A new harness remounts the model select on its harness default, which the change event that picked it cannot see yet.
  useEffect(remeasure, [harness]);
  useLeaveGuard(dirty && !pending);
  const reload = () => {
    fill(policy, revision);
    router.refresh();
  };
  const refusal = state.kind === "error" ? state : null;
  const errorId = (field: string) => `${id}-${field}-error`;
  const invalid = (field: string, help?: string) => refusalProps(state, field, errorId(field), help);
  const fieldError = (field: string) =>
    refusal?.field === field ? (
      <FieldDescription id={errorId(field)} className="text-destructive-foreground">
        {refusal.message}
      </FieldDescription>
    ) : null;
  const stale = state.kind === "stale" && !pending;
  const status = pending ? "Saving…" : refusal ? (refusal.field ? "Not saved." : null) : stale ? null : dirty ? "Unsaved changes" : STATUS[state.kind];
  return (
    <form
      ref={formRef}
      {...form}
      onSubmit={(event) => {
        if (pending) event.preventDefault();
        else form.onSubmit(event);
      }}
      onInput={remeasure}
      onChange={remeasure}
      aria-label={`Policy of ${repo}`}
      className="flex flex-col gap-3"
    >
      <h3 className="flex min-h-6 items-center font-medium text-sm">Policy</h3>
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="revision" value={loaded.revision} />
      <div key={loaded.fresh} className="grid gap-3 sm:grid-cols-2">
        <Field inert={pending}>
          <FieldLabel htmlFor={`${id}-autonomy`}>Autonomy</FieldLabel>
          <NativeSelect id={`${id}-autonomy`} name="autonomy" className="w-full" value={autonomy} {...invalid("autonomy")} onChange={(event) => setAutonomy(event.target.value as Autonomy)}>
            {AUTONOMY_LEVELS.map((level) => (
              <NativeSelectOption key={level} value={level}>
                {AUTONOMY_LABEL[level]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>{AUTONOMY_HINT[autonomy]}</FieldDescription>
          {fieldError("autonomy")}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-max-running`}>Max running jobs</FieldLabel>
          <Input id={`${id}-max-running`} {...invalid("maxRunning", `${id}-max-running-help`)} name="maxRunning" type="number" inputMode="numeric" min={1} max={MAX_RUNNING_LIMIT} step={1} readOnly={pending} defaultValue={loaded.policy.maxRunning ?? ""} placeholder="No repo cap" className="w-32 tabular-nums" />
          <FieldDescription id={`${id}-max-running-help`}>Leave empty to share the factory-wide cap with every repo.</FieldDescription>
          {fieldError("maxRunning")}
        </Field>
        <Field inert={pending}>
          <FieldLabel htmlFor={`${id}-harness`}>Default harness</FieldLabel>
          <NativeSelect id={`${id}-harness`} name="defaultHarness" className="w-full" value={harness} {...invalid("defaultHarness")} onChange={(event) => setHarness(event.target.value as HarnessId | "")}>
            <NativeSelectOption value="">Workspace default</NativeSelectOption>
            {HARNESS_IDS.map((harnessId) => {
              const usable = connected.includes(harnessId);
              return (
                <NativeSelectOption key={harnessId} value={harnessId} disabled={!usable && harnessId !== loaded.policy.defaultHarness}>
                  {usable ? HARNESSES[harnessId].label : `${HARNESSES[harnessId].label} (not connected)`}
                </NativeSelectOption>
              );
            })}
          </NativeSelect>
          {refusal?.field === "defaultHarness" ? (
            fieldError("defaultHarness")
          ) : harness !== "" && !connected.includes(harness) ? (
            <FieldDescription className="text-destructive-foreground">{HARNESSES[harness].label} is not connected, so jobs from issues fail. Connect it under Harnesses, or pick another.</FieldDescription>
          ) : null}
        </Field>
        <Field inert={pending}>
          <FieldLabel htmlFor={`${id}-model`}>Default model</FieldLabel>
          <NativeSelect key={`${harness}:${loaded.policy.defaultModel}`} id={`${id}-model`} name="defaultModel" className="w-full" disabled={harness === ""} {...invalid("defaultModel", `${id}-model-help`)} defaultValue={harness === loaded.policy.defaultHarness ? (loaded.policy.defaultModel ?? "") : ""}>
            <NativeSelectOption value="">Harness default</NativeSelectOption>
            {harness === ""
              ? null
              : HARNESSES[harness].models.map((model) => (
                  <NativeSelectOption key={model.id} value={model.id}>
                    {model.label}
                  </NativeSelectOption>
                ))}
          </NativeSelect>
          <FieldDescription id={`${id}-model-help`}>{harness === "" ? "Pick a harness to choose its model. Until then jobs use the workspace default model." : "Harness default lets the harness pick."}</FieldDescription>
          {fieldError("defaultModel")}
        </Field>
        <Field inert={pending} className="flex-row gap-3 sm:col-span-2">
          <input id={`${id}-bugbot`} name="requireBugbot" type="checkbox" defaultChecked={loaded.policy.requireBugbot} className="mt-0.5 size-4 shrink-0 accent-primary" />
          <div className="flex flex-1 flex-col gap-0.5 leading-snug">
            <FieldLabel htmlFor={`${id}-bugbot`}>Require Bugbot review</FieldLabel>
            {/* A div, not the default paragraph: the Learn more trigger is a button. */}
            <FieldDescription render={<div />}>
              Holds the factory&apos;s own merge until Bugbot reviews the latest commit.{" "}
              <Collapsible render={<span />}>
                <CollapsibleTrigger type="button" className="cursor-pointer rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-panel-open:hidden">Learn more</CollapsibleTrigger>
                <CollapsiblePanel render={<span />} className="block">
                  Your Merge is never held and shows a warning instead. If Bugbot never reviews a PR, the factory hands it to you {BUGBOT_WAIT_MS / 60_000} minutes after its latest commit, or when its checks finish if that is later.
                </CollapsiblePanel>
              </Collapsible>
            </FieldDescription>
          </div>
        </Field>
      </div>
      {stale ? (
        <div role="alert" className="flex items-center gap-3 rounded-lg bg-destructive/8 py-1.5 ps-3 pe-1.5 text-destructive-foreground text-xs">
          <span className="min-w-0 flex-1 text-pretty">{STALE}</span>
          <Button type="button" size="xs" variant="outline" className="press" onClick={reload}>
            Reload
          </Button>
        </div>
      ) : null}
      <div className="flex items-center justify-end gap-3">
        {refusal && !refusal.field ? (
          <FormError id={errorId("form")} className="mr-auto">
            {refusal.message}
          </FormError>
        ) : null}
        {status ? (
          <span role="status" className={refusal ? "text-sm text-destructive-foreground" : dirty && !pending ? "font-medium text-sm" : "text-sm text-muted-foreground"}>
            {status}
          </span>
        ) : null}
        {/* aria-busy, not disabled: a disabled button drops focus to the page, and focus stays on Save through a save. */}
        <Button type="submit" size="sm" variant={dirty ? "default" : "outline"} className="press aria-busy:opacity-64" aria-busy={pending || undefined} aria-label={`Save policy of ${repo}`}>
          {pending ? <Spinner /> : null}
          Save
        </Button>
      </div>
    </form>
  );
}
