"use client";

import { AUTONOMY_LABEL, AUTONOMY_LEVELS, type Autonomy, BUGBOT_WAIT_MS, HARNESS_IDS, HARNESSES, type HarnessId, MAX_RUNNING_LIMIT, type RepoPolicy } from "@factory/core";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { FormError } from "@/components/form-error";
import { refusalProps, useFocusRefused } from "@/components/kit/field-refusal";
import { kindError, useFormAction } from "@/components/kit/use-form-action";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Spinner } from "@/components/ui/spinner";
import { type RepoPolicyState, saveRepoPolicy } from "../../app/(dashboard)/repos/policy-action";

const STATUS: Partial<Record<RepoPolicyState["kind"], string>> = { saved: "Saved.", unchanged: "Nothing changed." };

const AUTONOMY_HINT: Record<Autonomy, string> = {
  auto: "The factory merges a PR once nothing blocks it.",
  trial: "The factory says when it would merge, and you press Merge.",
  off: "The factory never merges on its own and hands every PR to you.",
};

/** `connected` names the harnesses with a credential: a default on any other would fail every job from an issue. */
export function RepoPolicyForm({ repo, policy, connected }: { repo: string; policy: RepoPolicy; connected: readonly HarnessId[] }) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [autonomy, setAutonomy] = useState<Autonomy>(policy.autonomy);
  const [harness, setHarness] = useState<HarnessId | "">(policy.defaultHarness ?? "");
  const { state, pending, form } = useFormAction(
    async (previous: RepoPolicyState, data: FormData) => {
      const next = await saveRepoPolicy(previous, data);
      setRequestId(crypto.randomUUID());
      return next;
    },
    { kind: "idle" },
    kindError,
  );
  useFocusRefused(formRef, state);
  const errorId = `${id}-error`;
  const invalid = (field: string, help?: string) => refusalProps(state, field, errorId, help);
  return (
    <form ref={formRef} {...form} aria-label={`Policy of ${repo}`} className="flex flex-col gap-3">
      <h3 className="flex min-h-6 items-center font-medium text-sm">Policy</h3>
      <input type="hidden" name="repo" value={repo} />
      <input type="hidden" name="requestId" value={requestId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field>
          <FieldLabel htmlFor={`${id}-autonomy`}>Autonomy</FieldLabel>
          <NativeSelect id={`${id}-autonomy`} name="autonomy" className="w-full" value={autonomy} {...invalid("autonomy")} onChange={(event) => setAutonomy(event.target.value as Autonomy)}>
            {AUTONOMY_LEVELS.map((level) => (
              <NativeSelectOption key={level} value={level}>
                {AUTONOMY_LABEL[level]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <FieldDescription>{AUTONOMY_HINT[autonomy]}</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-max-running`}>Max running jobs</FieldLabel>
          <Input id={`${id}-max-running`} {...invalid("maxRunning", `${id}-max-running-help`)} name="maxRunning" type="number" inputMode="numeric" min={1} max={MAX_RUNNING_LIMIT} step={1} defaultValue={policy.maxRunning ?? ""} placeholder="No repo cap" className="w-32 tabular-nums" />
          <FieldDescription id={`${id}-max-running-help`}>Leave empty to share the factory-wide cap with every repo.</FieldDescription>
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-harness`}>Default harness</FieldLabel>
          <NativeSelect id={`${id}-harness`} name="defaultHarness" className="w-full" value={harness} {...invalid("defaultHarness")} onChange={(event) => setHarness(event.target.value as HarnessId | "")}>
            <NativeSelectOption value="">Workspace default</NativeSelectOption>
            {HARNESS_IDS.map((harnessId) => {
              const usable = connected.includes(harnessId);
              return (
                <NativeSelectOption key={harnessId} value={harnessId} disabled={!usable && harnessId !== policy.defaultHarness}>
                  {usable ? HARNESSES[harnessId].label : `${HARNESSES[harnessId].label} (not connected)`}
                </NativeSelectOption>
              );
            })}
          </NativeSelect>
          {harness !== "" && !connected.includes(harness) ? (
            <FieldDescription className="text-destructive-foreground">{HARNESSES[harness].label} is not connected, so jobs from issues fail. Connect it under Harnesses, or pick another.</FieldDescription>
          ) : null}
        </Field>
        <Field>
          <FieldLabel htmlFor={`${id}-model`}>Default model</FieldLabel>
          <NativeSelect key={`${harness}:${policy.defaultModel}`} id={`${id}-model`} name="defaultModel" className="w-full" disabled={harness === ""} {...invalid("defaultModel", `${id}-model-help`)} defaultValue={harness === policy.defaultHarness ? (policy.defaultModel ?? "") : ""}>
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
        </Field>
        <Field className="flex-row gap-3 sm:col-span-2">
          <input id={`${id}-bugbot`} name="requireBugbot" type="checkbox" defaultChecked={policy.requireBugbot} className="mt-0.5 size-4 shrink-0 accent-primary" />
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
      <div className="flex items-center justify-end gap-3">
        {state.kind === "error" ? (
          <FormError id={errorId} className="mr-auto">
            {state.message}
          </FormError>
        ) : null}
        {STATUS[state.kind] ? (
          <span role="status" className="text-sm text-muted-foreground">
            {STATUS[state.kind]}
          </span>
        ) : null}
        <Button type="submit" size="sm" disabled={pending} aria-label={`Save policy of ${repo}`}>
          {pending ? <Spinner /> : null}
          Save
        </Button>
      </div>
    </form>
  );
}
