"use client";

import { type ConnectionMethod, HARNESS_IDS, HARNESSES, type HarnessId, type JobHarness, type ProviderId, turnCredentialSource } from "@factory/core";
import { TASK_MAX } from "@factory/events";
import { ArrowUpIcon, HistoryIcon } from "lucide-react";
import { type FormEvent, type KeyboardEvent, startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FormError } from "@/components/form-error";
import { recentTasks } from "@/components/home/home-model";
import { KbdHint } from "@/components/kit/kbd-hint";
import { insideLayer, isTyping } from "@/components/kit/use-list-keys";
import { PillOption, PillSelect } from "@/components/home/pill-select";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useBoard } from "../../live/board-provider";
import { type ActionState, createJob } from "../../jobs/actions";

// Ids this tab has submitted. A soft Back remounts the form with the server's old id, so it must not reuse one.
const spent = new Set<string>();

type Connected = Partial<Record<ProviderId, ConnectionMethod>>;

const usable = (harness: HarnessId, connected: Connected) => turnCredentialSource(harness, connected[harness] ?? null, null) !== null;

const FOCUS_KEYS = new Set(["/", "c"]);

export type RepoOption = { fullName: string; preset: JobHarness };

/** `preset` is the workspace default, and each repo's own preset already falls back to it. */
// A submit before hydration would fall back to a plain GET with the fields in the URL, so submitting waits for it.
const noSubscribe = () => () => {};
const useHydrated = () => useSyncExternalStore(noSubscribe, () => true, () => false);

export function NewJobForm({ submissionId: rendered, repos, connected, preset: workspace }: { submissionId: string; repos: readonly RepoOption[]; connected: Connected; preset: JobHarness }) {
  const [submissionId, setSubmissionId] = useState(() => (spent.has(rendered) ? crypto.randomUUID() : rendered));
  const presetOf = (fullName: string): JobHarness => {
    const chosen = repos.find((option) => option.fullName === fullName)?.preset ?? workspace;
    if (usable(chosen.harness, connected)) return chosen;
    return { harness: HARNESS_IDS.find((id) => usable(id, connected)) ?? chosen.harness, model: null };
  };
  const [repo, setRepo] = useState(repos.length === 1 ? (repos[0]?.fullName ?? "") : "");
  const preset = presetOf(repo);
  const [harness, setHarness] = useState<HarnessId>(preset.harness);
  const [task, setTask] = useState("");
  const [model, setModel] = useState(preset.model ?? "");
  const hydrated = useHydrated();
  const [state, action, pending] = useActionState((previous: ActionState, form: FormData) => {
    spent.add(String(form.get("submissionId")));
    return createJob(previous, form);
  }, { error: null });
  const recent = recentTasks(useBoard().cards);
  const form = useRef<HTMLFormElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) setSubmissionId(crypto.randomUUID());
    };
    window.addEventListener("pageshow", restored);
    return () => window.removeEventListener("pageshow", restored);
  }, []);

  useEffect(() => {
    const focusComposer = (event: globalThis.KeyboardEvent) => {
      if (!FOCUS_KEYS.has(event.key) || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || event.isComposing || event.repeat || isTyping(event.target) || insideLayer(event.target)) return;
      event.preventDefault();
      textarea.current?.focus();
    };
    window.addEventListener("keydown", focusComposer);
    return () => window.removeEventListener("keydown", focusComposer);
  }, []);

  // Safari fires the Enter that confirms an IME composition after compositionend, with isComposing false.
  // Composition events, unlike keyCode 229, also leave a soft keyboard's plain Enter alone.
  const composing = useRef(false);
  const compositionEnded = useRef<ReturnType<typeof setTimeout> | null>(null);
  const submitOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (composing.current) return;
    if (pending) return;
    form.current?.requestSubmit();
  };

  // Dispatching from onSubmit, not the form's action prop, keeps React from resetting the fields after a refused submit.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };

  const reuse = (title: string) => {
    setTask(title);
    textarea.current?.focus();
  };

  return (
    <form ref={form} method="post" onSubmit={submit} className="flex flex-col gap-3">
      <input type="hidden" name="submissionId" value={submissionId} />
      <div className="rounded-2xl border bg-card shadow-xs/5 transition-[border-color,box-shadow] focus-within:border-ring/64 focus-within:ring-[3px] focus-within:ring-ring/16 has-aria-invalid:border-destructive/36">
        <label htmlFor="task" className="sr-only">
          Task
        </label>
        <textarea
          ref={textarea}
          id="task"
          name="task"
          rows={1}
          required
          maxLength={TASK_MAX}
          value={task}
          onChange={(event) => setTask(event.target.value)}
          onKeyDown={submitOnEnter}
          onCompositionStart={() => {
            if (compositionEnded.current) clearTimeout(compositionEnded.current);
            composing.current = true;
          }}
          onCompositionEnd={() => {
            compositionEnded.current = setTimeout(() => {
              composing.current = false;
            }, 0);
          }}
          onBlur={() => {
            composing.current = false;
          }}
          aria-invalid={state.error ? true : undefined}
          aria-describedby={state.error ? "task-error" : undefined}
          placeholder="Add a /health route that returns the build's commit sha"
          className="field-sizing-content block max-h-72 min-h-24 w-full resize-none bg-transparent px-4 pt-3.5 text-foreground text-sm/6 outline-none placeholder:text-muted-foreground/72"
        />
        <div className="flex items-end gap-1 p-2 ps-1.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-0.5">
            <PillSelect
              id="repo"
              name="repo"
              label="Repository"
              required
              value={repo}
              className="max-w-full font-mono sm:max-w-64"
              onChange={(event) => {
                const next = presetOf(event.target.value);
                setRepo(event.target.value);
                setHarness(next.harness);
                setModel(next.model ?? "");
              }}
            >
              {repos.length > 1 ? (
                <PillOption value="" disabled>
                  Pick a repository
                </PillOption>
              ) : null}
              {repos.map((option) => (
                <PillOption key={option.fullName} value={option.fullName}>
                  {option.fullName}
                </PillOption>
              ))}
            </PillSelect>
            <PillSelect
              id="harness"
              name="harness"
              label="Harness"
              value={harness}
              onChange={(event) => {
                const next = event.target.value as HarnessId;
                setHarness(next);
                setModel(next === preset.harness ? (preset.model ?? "") : "");
              }}
            >
              {HARNESS_IDS.map((id) => (
                <PillOption key={id} value={id} disabled={!usable(id, connected)}>
                  {usable(id, connected) ? HARNESSES[id].label : `${HARNESSES[id].label} (not connected)`}
                </PillOption>
              ))}
            </PillSelect>
            <PillSelect id="model" name="model" label="Model" value={model} onChange={(event) => setModel(event.target.value)}>
              <PillOption value="">Default model</PillOption>
              {HARNESSES[harness].models.map((model) => (
                <PillOption key={model.id} value={model.id}>
                  {model.label}
                </PillOption>
              ))}
            </PillSelect>
          </div>
          <Button type="submit" size="icon-sm" disabled={pending || !hydrated} aria-label="Start job" aria-busy={pending || undefined} className="shrink-0 rounded-full transition-[box-shadow,scale,opacity] duration-150 ease-out active:scale-[0.97] sm:size-8">
            {pending ? <Spinner /> : <ArrowUpIcon />}
          </Button>
        </div>
      </div>
      {state.error ? <FormError id="task-error">{state.error}</FormError> : null}
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        {recent.length > 0 ? (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="group" aria-label="Recent tasks">
            {recent.map((title) => (
              <button
                key={title}
                type="button"
                onClick={() => reuse(title)}
                className="inline-flex h-7 max-w-full cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-muted-foreground text-xs outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]"
              >
                <HistoryIcon aria-hidden className="size-3 shrink-0" />
                <span className="truncate">{title}</span>
              </button>
            ))}
          </div>
        ) : null}
        <span className="ms-auto hidden shrink-0 items-center gap-3 pt-1 md:inline-flex">
          <KbdHint keys={["Enter"]} label="start" />
          <KbdHint keys={["Shift", "Enter"]} label="new line" />
          <KbdHint keys={["/"]} label="focus" />
        </span>
      </div>
    </form>
  );
}
