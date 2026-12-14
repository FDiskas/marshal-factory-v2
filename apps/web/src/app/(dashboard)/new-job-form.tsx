"use client";

import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { type ConnectionMethod, HARNESS_IDS, HARNESSES, type HarnessId, type JobHarness, type ProviderId, turnCredentialSource } from "@factory/core";
import { TASK_MAX } from "@factory/events";
import { ArrowUpIcon, ChevronRightIcon, BugIcon, CheckIcon, FlaskConicalIcon, GitBranchIcon, type LucideIcon, PackageIcon, SquarePlusIcon } from "lucide-react";
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { flushSync } from "react-dom";
import { type FormEvent, type KeyboardEvent, startTransition, useActionState, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { FormError } from "@/components/form-error";
import { FadeScroller } from "@/components/home/fade-scroller";
import { Greeting } from "@/components/home/greeting";
import { placeholderRange, STARTERS, type StarterIcon } from "@/components/home/home-model";
import { fieldError, reachable } from "@/components/kit/use-form-action";
import { insideLayer, isTyping } from "@/components/kit/use-list-keys";
import { Button } from "@/components/ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { type ActionState, createJob } from "../../jobs/actions";

// Ids this tab has submitted. A soft Back remounts the form with the server's old id, so it must not reuse one.
const spent = new Set<string>();

type Connected = Partial<Record<ProviderId, ConnectionMethod>>;

const usable = (harness: HarnessId, connected: Connected) => turnCredentialSource(harness, connected[harness] ?? null, null) !== null;

const FOCUS_KEYS = new Set(["/", "c"]);

const easeOut = [0.23, 1, 0.32, 1] as const;
const spring = { type: "spring", duration: 0.3, bounce: 0 } as const;
const softSpring = { type: "spring", duration: 0.4, bounce: 0 } as const;
const fade = { duration: 0.2, ease: easeOut } as const;

const PLACEHOLDERS = [
  "Describe a change, and an agent turns it into a pull request…",
  "Add a /health route that returns the build's commit sha",
  "Fix the flaky test in the signup flow",
  "Bump the dependencies and fix what breaks",
];

export type RepoOption = { fullName: string; preset: JobHarness };

// A submit before hydration would fall back to a plain GET with the fields in the URL, so submitting waits for it.
const noSubscribe = () => () => {};
const useHydrated = () => useSyncExternalStore(noSubscribe, () => true, () => false);

const pill = "cursor-pointer outline-none transition-[background-color,border-color,color,scale] duration-150 ease-out focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.97]";

/** `preset` is the workspace default, and each repo's own preset already falls back to it. */
const IME_CONFIRM_MS = 100;

export function NewJobForm({ submissionId: rendered, login, repos, connected, preset: workspace, manageRepos = false }: { submissionId: string; login: string; repos: readonly RepoOption[]; connected: Connected; preset: JobHarness; manageRepos?: boolean }) {
  const reduce = useReducedMotion();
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
  const [placeholder, setPlaceholder] = useState(0);
  const hydrated = useHydrated();
  const [state, action, pending] = useActionState(
    reachable((previous: ActionState, form: FormData) => {
      spent.add(String(form.get("submissionId")));
      return createJob(previous, form);
    }, fieldError),
    { error: null },
  );
  const form = useRef<HTMLFormElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const starter = useRef<{ timer: ReturnType<typeof setInterval>; text: string } | null>(null);
  const models = [{ value: "", label: "Default model" }, ...HARNESSES[harness].models.map((option) => ({ value: option.id, label: option.label }))];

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

  useEffect(() => {
    if (reduce || task) return;
    const timer = setInterval(() => setPlaceholder((p) => (p + 1) % PLACEHOLDERS.length), 3200);
    return () => clearInterval(timer);
  }, [reduce, task]);

  const stopStarter = () => {
    if (starter.current) clearInterval(starter.current.timer);
    starter.current = null;
  };
  useEffect(() => stopStarter, []);

  // Safari fires the Enter that confirms an IME composition just after compositionend, with isComposing false. An Enter
  // that close to the end of a composition is that confirmation. A clock, unlike a cleared-later flag, has no race with
  // the next event, and composition events, unlike keyCode 229, leave a soft keyboard's plain Enter alone.
  const composing = useRef(false);
  const compositionEndedAt = useRef(Number.NEGATIVE_INFINITY);
  const submitOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (composing.current || performance.now() - compositionEndedAt.current < IME_CONFIRM_MS) return;
    if (pending) return;
    finishStarter();
    form.current?.requestSubmit();
  };

  // Dispatching from onSubmit, not the form's action prop, keeps React from resetting the fields after a refused submit.
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    finishStarter();
    const data = new FormData(event.currentTarget);
    startTransition(() => action(data));
  };

  const editTask = (value: string) => {
    stopStarter();
    setTask(value);
  };

  const selectPlaceholder = (text: string) => {
    const range = placeholderRange(text);
    if (range) requestAnimationFrame(() => textarea.current?.setSelectionRange(range[0], range[1]));
  };
  // A submit mid-animation would post the partial text, so it lands the whole template in the DOM first.
  const finishStarter = () => {
    const running = starter.current;
    if (!running) return;
    stopStarter();
    flushSync(() => setTask(running.text));
    selectPlaceholder(running.text);
  };
  const reuse = (title: string) => {
    stopStarter();
    textarea.current?.focus();
    if (reduce) {
      setTask(title);
      selectPlaceholder(title);
      return;
    }
    let shown = 0;
    const timer = setInterval(() => {
      shown = Math.min(title.length, shown + 6);
      setTask(title.slice(0, shown));
      if (shown >= title.length) {
        stopStarter();
        selectPlaceholder(title);
      }
    }, 16);
    starter.current = { timer, text: title };
  };

  const chooseRepo = (fullName: string) => {
    const next = presetOf(fullName);
    setRepo(fullName);
    setHarness(next.harness);
    setModel(next.model ?? "");
  };

  return (
    <MotionConfig reducedMotion="user">
      <Greeting login={login} busy={pending} />
      <form ref={form} method="post" onSubmit={submit} className="flex flex-col">
        <input type="hidden" name="submissionId" value={submissionId} />
        <div className="@container relative z-10 rounded-2xl border bg-card shadow-xs/5 transition-[border-color,box-shadow] focus-within:border-ring/64 focus-within:ring-[3px] focus-within:ring-ring/16 has-aria-invalid:border-destructive/36">
          <div className="relative">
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
              onChange={(event) => editTask(event.target.value)}
              onKeyDown={submitOnEnter}
              onCompositionStart={() => {
                composing.current = true;
              }}
              onCompositionEnd={() => {
                composing.current = false;
                compositionEndedAt.current = performance.now();
              }}
              onBlur={() => {
                composing.current = false;
              }}
              aria-invalid={state.error ? true : undefined}
              aria-describedby={state.error ? "task-error" : undefined}
              className="field-sizing-content block max-h-44 min-h-22 w-full resize-none bg-transparent px-4 pt-3.5 text-foreground text-sm/6 outline-none"
            />
            {task ? null : (
              <div aria-hidden className="pointer-events-none absolute inset-x-4 top-3.5 overflow-hidden text-muted-foreground/72 text-sm/6">
                <AnimatePresence initial={false} mode="wait">
                  <motion.span key={placeholder} className="block truncate" initial={{ opacity: 0, y: 6, filter: "blur(2px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} exit={{ opacity: 0, y: -6, filter: "blur(2px)" }} transition={fade}>
                    {PLACEHOLDERS[placeholder]}
                  </motion.span>
                </AnimatePresence>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1 p-2 ps-2.5">
            <RadioGroup
              name="harness"
              value={harness}
              onValueChange={(value) => {
                const next = value as HarnessId;
                setHarness(next);
                setModel(next === preset.harness ? (preset.model ?? "") : "");
              }}
              aria-label="Harness"
              className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
            >
              {HARNESS_IDS.map((id) => {
                const ready = usable(id, connected);
                return (
                  <Radio.Root
                    key={id}
                    value={id}
                    disabled={!ready}
                    title={ready ? undefined : `${HARNESSES[id].label} is not connected`}
                    className={cn(
                      pill,
                      "inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-full border px-2.5 font-medium text-xs",
                      "data-checked:border-primary/24 data-checked:bg-primary/8 data-checked:text-primary dark:data-checked:text-foreground dark:data-checked:bg-primary/20 dark:data-checked:border-primary/40",
                      "data-unchecked:border-transparent data-unchecked:text-muted-foreground data-unchecked:hover:bg-accent data-unchecked:hover:text-foreground",
                      "data-disabled:hidden data-disabled:cursor-not-allowed data-disabled:opacity-48 @lg:data-disabled:inline-flex",
                    )}
                  >
                    {HARNESSES[id].label}
                  </Radio.Root>
                );
              })}
            </RadioGroup>
            <Select name="model" items={models} value={model} onValueChange={(value) => setModel(typeof value === "string" ? value : "")}>
              <SelectTrigger aria-label="Model" size="sm" className="w-auto min-w-0 shrink-0 border-transparent bg-transparent text-sm shadow-none before:hidden hover:bg-accent dark:bg-transparent">
                <SelectValue />
              </SelectTrigger>
              <SelectPopup align="end">
                {models.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectPopup>
            </Select>
            <Button type="submit" size="icon-sm" disabled={pending || !hydrated} aria-label="Start job" aria-busy={pending || undefined} className="shrink-0 rounded-full transition-[box-shadow,scale,opacity] duration-150 ease-out active:scale-[0.97] sm:size-8">
              <AnimatePresence initial={false} mode="popLayout">
                <motion.span key={pending ? "pending" : "send"} className="flex" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={fade}>
                  {pending ? <Spinner /> : <ArrowUpIcon />}
                </motion.span>
              </AnimatePresence>
            </Button>
          </div>
        </div>
        <div className="-mt-3 rounded-b-2xl border border-t-0 bg-muted/48 px-3 pt-5.5 pb-2.5">
          <div className="flex items-center gap-2">
            <span id="repo-label" className="shrink-0 text-muted-foreground text-xs">
              Repository
            </span>
            <FadeScroller className="-my-1 flex min-w-0 flex-1 items-center py-1">
              <RadioGroup name="repo" value={repo} onValueChange={(value) => chooseRepo(String(value))} aria-labelledby="repo-label" className="flex shrink-0 items-center gap-1.5">
                {repos.map((option) => (
                  <Radio.Root
                    key={option.fullName}
                    value={option.fullName}
                    className={cn(
                      pill,
                      "group/repo inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border ps-1 pe-2.5 font-medium text-xs",
                      "data-checked:border-primary/32 data-checked:bg-primary/8 data-checked:text-primary dark:data-checked:text-foreground dark:data-checked:bg-primary/20 dark:data-checked:border-primary/40",
                      "data-unchecked:border-border data-unchecked:bg-background data-unchecked:text-foreground/80 data-unchecked:hover:border-input data-unchecked:hover:text-foreground",
                    )}
                  >
                    <span className="relative flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground group-data-checked/repo:bg-primary group-data-checked/repo:text-primary-foreground">
                      <AnimatePresence initial={false} mode="popLayout">
                        {option.fullName === repo ? (
                          <motion.span key="on" className="flex" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={spring}>
                            <CheckIcon className="size-3" strokeWidth={3} />
                          </motion.span>
                        ) : (
                          <motion.span key="icon" className="flex" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                            <GitBranchIcon className="size-3" />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                    {option.fullName}
                  </Radio.Root>
                ))}
              </RadioGroup>
              {manageRepos ? (
                <Link href="/repos" className="ms-1.5 inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-2 text-muted-foreground text-xs outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
                  Manage
                  <ChevronRightIcon aria-hidden className="size-3" />
                </Link>
              ) : null}
            </FadeScroller>
          </div>
        </div>
        {state.error ? (
          <FormError id="task-error" className="mt-3 px-1">
            {state.error}
          </FormError>
        ) : null}
        {task === "" ? (
          <div role="group" aria-label="Starting points" className="mt-6 flex flex-wrap justify-center gap-2">
            {STARTERS.map((starter, i) => (
              <motion.button
                key={starter.label}
                type="button"
                onClick={() => reuse(starter.text)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...softSpring, delay: 0.04 + 0.03 * Math.min(i, 6) }}
                whileTap={{ scale: 0.97 }}
                className="inline-flex h-8 max-w-full cursor-pointer items-center gap-2 rounded-full border bg-background px-3 text-muted-foreground text-xs outline-none transition-[background-color,border-color,color] duration-150 ease-out hover:border-input hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:text-sm"
              >
                <StarterGlyph icon={starter.icon} />
                <span className="max-w-56 truncate">{starter.label}</span>
              </motion.button>
            ))}
          </div>
        ) : null}
      </form>
    </MotionConfig>
  );
}

const STARTER_ICONS: Record<StarterIcon, { Icon: LucideIcon; tone: string }> = {
  bug: { Icon: BugIcon, tone: "text-destructive-foreground" },
  test: { Icon: FlaskConicalIcon, tone: "text-success-foreground" },
  feature: { Icon: SquarePlusIcon, tone: "text-info-foreground" },
  upgrade: { Icon: PackageIcon, tone: "text-warning-foreground" },
};

function StarterGlyph({ icon }: { icon: StarterIcon }) {
  const { Icon, tone } = STARTER_ICONS[icon];
  return <Icon aria-hidden className={cn("size-3.5 shrink-0", tone)} />;
}
