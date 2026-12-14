"use client";

import { ANSWER_TEXT_MAX, answerText, type CardQuestion, jobActions, MESSAGE_TEXT_MAX, type No, watchUntil } from "@factory/core";
import { PR_FAILURE_HINTS } from "@factory/events";
import { CircleDotIcon, GitMergeIcon, MessageCircleQuestionIcon, RotateCcwIcon, SendIcon, SquareIcon, Undo2Icon } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogPopup,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Who } from "@/components/activity/actor-names";
import { useUnreachable } from "@/components/job/feed-reach";
import { Reason } from "@/components/job/reason";
import { fieldError, kindError, useFormAction } from "@/components/kit/use-form-action";
import { useMe } from "@/components/me";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { type AnswerState, answerQuestion, approveMerge, type ControlFormState, controlJob, type MergeFormState, type RevertFormState, retryPr, retryRevert } from "../../../../jobs/actions";
import { actsOf, canInterrupt, type GivenAnswer, idleAfterInterrupt, interruptOf, isStopping, type JobView, latestTurn, type MessageRoute, messageRoute, retriablePrTurn } from "../../../../live/timeline";

function RetryPr({ turn }: { turn: string }) {
  const { state, pending, form } = useFormAction(retryPr, { error: null }, fieldError, { typed: false });
  return (
    <form {...form} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="turn" value={turn} />
      <Button type="submit" variant="outline" disabled={pending} className="press">
        {pending ? <Spinner /> : <RotateCcwIcon />}
        Retry PR
      </Button>
      {state.error ? <span className="text-xs text-destructive-foreground">{state.error}</span> : null}
    </form>
  );
}

export function PrControls({ view }: { view: JobView }) {
  const offer = jobActions(actsOf(view), useMe()).retryPr;
  const pr = latestTurn(view)?.pr;
  if (pr?.result?.kind !== "failed") return null;
  const retriable = retriablePrTurn(view);
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-destructive/24 bg-destructive/6 px-3.5 py-2.5 text-[13px] sm:flex-row sm:items-center sm:justify-between">
      {pr.retrying ? (
        <p className="flex items-center gap-2 text-muted-foreground" aria-live="polite">
          <Spinner className="size-3.5" />
          Retrying the PR
        </p>
      ) : (
        <p className="text-pretty">{PR_FAILURE_HINTS[pr.result.reason]}</p>
      )}
      {retriable ? offer === true ? <RetryPr key={retriable} turn={retriable} /> : <Reason no={offer} className="sm:max-w-64 sm:text-right" /> : null}
    </div>
  );
}

export function AnswerStatus({ question, state, recorded }: { question: CardQuestion; state: AnswerState; recorded: GivenAnswer | undefined }) {
  if (recorded) {
    return (
      <p className="flex items-center gap-2 text-muted-foreground" aria-live="polite">
        <Spinner className="size-3.5 shrink-0" />
        <span className="min-w-0 break-words">
          <Who actor={recorded.by} className="" /> answered: {answerText(question, recorded)}. Starting the answer turn.
        </span>
      </p>
    );
  }
  switch (state.kind) {
    case "already_answered":
      return <p className="text-muted-foreground" aria-live="polite">Already answered by <Who actor={state.answer.by} className="" />: {answerText(question, state.answer)}</p>;
    case "closed":
      return <p className="text-destructive-foreground" aria-live="polite">This question is closed. The job moved on, so no turn was started.</p>;
    case "error":
      return <p className="text-destructive-foreground" aria-live="polite">{state.message}</p>;
    case "idle":
    case "recorded":
      return null;
  }
}

type DraftBox = "question" | "message";

/**
 * Text typed into a box that left the page before it was sent, per job: an answer whose question closed in another
 * tab, kept for the message box that takes its place, or for the question card when it shows again.
 */
const leftDrafts = new Map<string, { text: string; from: DraftBox }>();

/** Keeps the box's unsent text when it unmounts, and hands it the text a box of this job left, once, after mount. */
function useLeftDraft(job: string, box: DraftBox, restore: (text: string, from: DraftBox) => void) {
  const draft = useRef("");
  const restoreRef = useRef(restore);
  useEffect(() => {
    restoreRef.current = restore;
  });
  useEffect(() => {
    const left = leftDrafts.get(job);
    leftDrafts.delete(job);
    if (left) {
      draft.current = left.text;
      restoreRef.current(left.text, left.from);
    }
    return () => {
      if (draft.current.trim() !== "") leftDrafts.set(job, { text: draft.current, from: box });
    };
  }, [job, box]);
  return draft;
}

export function QuestionCard({ job, question, answered, blocked = null }: { job: string; question: CardQuestion; answered: GivenAnswer | undefined; blocked?: No | null }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const { state, pending, form: answerForm } = useFormAction(answerQuestion, { kind: "idle" }, kindError);
  const answerBox = useRef<HTMLTextAreaElement>(null);
  const draft = useLeftDraft(job, "question", (text) => {
    if (answerBox.current) answerBox.current.value = text;
  });
  useEffect(() => {
    if (state.kind === "recorded") draft.current = "";
  }, [state, draft]);
  const done = answered !== undefined || state.kind === "recorded" || state.kind === "already_answered" || state.kind === "closed";
  const locked = pending || done || blocked !== null;
  const unreachable = useUnreachable();
  return (
    <section aria-label="Question" className="flex flex-col gap-3 rounded-xl border border-primary/24 bg-primary/5 px-3.5 py-3 text-sm">
      <p className="flex gap-2 font-medium text-pretty">
        <MessageCircleQuestionIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-primary-text" />
        <span className="min-w-0 break-words whitespace-pre-wrap">{question.text}</span>
      </p>
      <form {...answerForm} className="flex flex-col gap-3">
        <input type="hidden" name="job" value={job} />
        <input type="hidden" name="question" value={question.id} />
        <input type="hidden" name="requestId" value={requestId} />
        {question.options.length > 0 ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            {question.options.map((option, i) => (
              <Button key={i} type="submit" name="option" value={i} variant="outline" disabled={locked || unreachable !== null} className="press h-auto min-h-8 justify-start bg-background py-1.5 text-left whitespace-normal">
                {option}
              </Button>
            ))}
          </div>
        ) : null}
        <Textarea
          ref={answerBox}
          name="text"
          rows={2}
          className="bg-background"
          onChange={(event) => {
            draft.current = event.target.value;
          }}
          data-question-answer=""
          maxLength={ANSWER_TEXT_MAX}
          disabled={locked}
          aria-label={question.options.length > 0 ? "A note with the option, or an answer of your own" : "Your answer"}
          placeholder={question.options.length > 0 ? "Add a note, or answer in your own words" : "Tell the agent how to proceed"}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {blocked && !answered ? <Reason no={blocked} /> : unreachable && !done ? <p className="text-xs text-muted-foreground">{unreachable}</p> : <AnswerStatus question={question} state={state} recorded={answered} />}
          <Button type="submit" disabled={locked || unreachable !== null} className="press ms-auto">
            {pending ? <Spinner /> : <SendIcon />}
            Send answer
          </Button>
        </div>
      </form>
    </section>
  );
}

type RouteText = { label: string; hint: string; button: string };

const ROUTE_TEXT: Record<MessageRoute, RouteText> = {
  steer: { label: "Steer the agent", hint: "The agent gets this in its current turn.", button: "Steer" },
  continue: { label: "Continue with a message", hint: "Starts a new turn in the same session.", button: "Continue" },
  send_back: { label: "Send back to the agent", hint: "Moves the job back to Implementing with your message.", button: "Send back" },
};

/** A steer before the turn runs waits for it: the reactor hands it over when the turn starts. */
const BEFORE_TURN_TEXT: RouteText = { label: "Message the agent", hint: "The agent gets this when its turn starts.", button: "Send" };

function ControlError({ state }: { state: ControlFormState }) {
  return state.kind === "error" ? (
    <p className="text-xs text-destructive-foreground" aria-live="polite">
      {state.message}
    </p>
  ) : null;
}

function MessageBox({ job, copy, blocked, beside }: { job: string; copy: RouteText; blocked: No | null; beside: ReactNode }) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [text, setText] = useState("");
  const [carried, setCarried] = useState(false);
  const draft = useLeftDraft(job, "message", (left, from) => {
    setText(left);
    setCarried(from === "question");
  });
  useEffect(() => {
    draft.current = text;
  }, [text, draft]);
  const { state, pending, form: messageForm } = useFormAction(
    async (previous: ControlFormState, form: FormData) => {
      const next = await controlJob(previous, form);
      if (next.kind === "recorded") {
        setText("");
        setCarried(false);
        setRequestId(crypto.randomUUID());
      }
      return next;
    },
    { kind: "idle" },
    kindError,
  );
  const { label, hint, button } = copy;
  const field = useId();
  const unreachable = useUnreachable();
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <label htmlFor={field} className="flex min-w-0 flex-col gap-0.5 text-[13px] font-medium">
          {label}
          <span className="text-xs font-normal text-muted-foreground">{hint}</span>
        </label>
        {beside}
      </div>
      {carried ? <p className="text-xs text-muted-foreground" aria-live="polite">The question was answered elsewhere. Your draft is kept here.</p> : null}
      <form {...messageForm} className="flex flex-col gap-2" aria-label={label}>
        <input type="hidden" name="job" value={job} />
        <input type="hidden" name="action" value="message" />
        <input type="hidden" name="requestId" value={requestId} />
        <Textarea id={field} name="text" rows={2} maxLength={MESSAGE_TEXT_MAX} value={text} onChange={(e) => setText(e.target.value)} disabled={pending || blocked !== null} placeholder="Tell the agent what to do" />
        <div className="flex flex-wrap items-center justify-between gap-2">
          {blocked ? <Reason no={blocked} /> : unreachable ? <p className="text-xs text-muted-foreground">{unreachable}</p> : <ControlError state={state} />}
          <Button type="submit" disabled={pending || blocked !== null || unreachable !== null || text.trim() === ""} className="press ms-auto">
            {pending ? <Spinner /> : <SendIcon />}
            {button}
          </Button>
        </div>
      </form>
    </>
  );
}

function useControl(job: string, action: "interrupt" | "stop") {
  const [requestId] = useState(() => crypto.randomUUID());
  const { state, pending, form } = useFormAction(controlJob, { kind: "idle" }, kindError, { typed: false });
  const fields = (
    <>
      <input type="hidden" name="job" value={job} />
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="requestId" value={requestId} />
    </>
  );
  return { state, form, pending, fields };
}

function InterruptButton({ job, blocked, ending }: { job: string; blocked: No | null; ending: boolean }) {
  const { state, form, pending, fields } = useControl(job, "interrupt");
  const unreachable = useUnreachable();
  return (
    <form {...form} className="flex flex-col items-end gap-1">
      {fields}
      <Button type="submit" variant="outline" disabled={pending || ending || blocked !== null || unreachable !== null} title={unreachable ?? undefined} className="press">
        {pending || ending ? <Spinner /> : <CircleDotIcon />}
        {ending ? "Interrupting" : "Interrupt"}
      </Button>
      {blocked ? <Reason no={blocked} className="max-w-56 text-right" /> : <ControlError state={state} />}
    </form>
  );
}

/**
 * Stop in the job's header, and in the Inbox. A failed stop says so inside its dialog, which stays open with focus on
 * Stop job, so the header keeps its shape. `size`: `sm` in the header's band of actions, the default beside other content buttons.
 */
export function StopButton({ job, pr = false, size = "sm" }: { job: string; pr?: boolean; size?: "sm" | "default" }) {
  const { state, form, pending, fields } = useControl(job, "stop");
  const unreachable = useUnreachable();
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (state.kind === "error") confirm.current?.focus();
  }, [state]);
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size={size} disabled={pending} className="press hover:border-destructive/32 hover:text-destructive-foreground" />}>
        {pending ? <Spinner /> : <SquareIcon />}
        Stop job
      </AlertDialogTrigger>
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>Stop this job?</AlertDialogTitle>
          <AlertDialogDescription>{pr ? "Ends the job and frees its slot. Its PR stays open." : "Ends the job and frees its slot."}</AlertDialogDescription>
        </AlertDialogHeader>
        <form {...form}>
          {fields}
          {unreachable || state.kind === "error" ? (
            <p role="alert" className={cn("px-6 pb-4 text-sm", unreachable ? "text-muted-foreground" : "text-destructive-foreground")}>
              {unreachable ?? (state.kind === "error" ? state.message : null)}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" />}>Keep running</AlertDialogClose>
            <Button ref={confirm} type="submit" variant="destructive" aria-disabled={pending || unreachable !== null} onClick={(e) => (pending || unreachable !== null) && e.preventDefault()} className="press">
              {pending ? <Spinner /> : null}
              Stop job
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogPopup>
    </AlertDialog>
  );
}

function heldOr(offer: true | No, shown: boolean): No | null | "hidden" {
  if (!shown) return "hidden";
  if (offer === true) return null;
  return offer.no === "held_by" ? offer : "hidden";
}

/** The message box and Interrupt. Their states come from the facts in the view, never from an action's return value. Stop lives in the job's header. */
export function JobControls({ job, view }: { job: string; view: JobView }) {
  const can = jobActions(actsOf(view), useMe());
  if (isStopping(view)) {
    return (
      <p className="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-[13px] text-muted-foreground" aria-live="polite">
        <Spinner className="size-3.5" />
        Stopping. The turn ends, then the job stops and its sandbox is released.
      </p>
    );
  }
  const route = messageRoute(view);
  const steer = heldOr(can.steer, route !== null);
  const interrupt = heldOr(can.interrupt, canInterrupt(view));
  const ending = interruptOf(view) !== null;
  const interruptButton = interrupt !== "hidden" ? <InterruptButton key={latestTurn(view)?.id} job={job} blocked={interrupt} ending={ending} /> : null;
  if (!route || steer === "hidden") {
    return interruptButton ? (
      <section aria-label="Controls" className="flex justify-end rounded-xl border px-3.5 py-2.5">
        {interruptButton}
      </section>
    ) : null;
  }
  const idle = idleAfterInterrupt(view);
  return (
    <section aria-label="Controls" className={cn("flex flex-col gap-2 rounded-xl border bg-card px-3.5 py-3", idle && "border-primary/24 bg-primary/5")}>
      {idle ? <p className="text-[13px] text-pretty">The turn was interrupted. Nothing runs until you write to the agent.</p> : null}
      {ending ? <p className="text-[13px] text-pretty text-muted-foreground" aria-live="polite">Interrupting. The turn ends shortly.</p> : null}
      <MessageBox job={job} copy={route === "steer" && latestTurn(view)?.state !== "running" ? BEFORE_TURN_TEXT : ROUTE_TEXT[route]} blocked={steer} beside={interruptButton} />
    </section>
  );
}

export function MergeButton({ job, headSha }: { job: string; headSha: string }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const { state, pending, form } = useFormAction<MergeFormState>(approveMerge, { kind: "idle" }, kindError, { typed: false });
  return (
    <form {...form} className="flex flex-col items-end gap-1">
      <input type="hidden" name="job" value={job} />
      <input type="hidden" name="headSha" value={headSha} />
      <input type="hidden" name="requestId" value={requestId} />
      <Button type="submit" disabled={pending || state.kind === "recorded"} className="press">
        {pending || state.kind === "recorded" ? <Spinner /> : <GitMergeIcon />}
        Merge
      </Button>
      {state.kind === "error" ? (
        <p className="text-xs text-destructive-foreground" aria-live="polite">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

const OUTCOME_TITLE = { merge: "Merging", would_merge: "Would merge", pending: "Waiting", handover: "Handed over" } as const;

export function RetryRevertButton({ job }: { job: string }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const { state, pending, form } = useFormAction<RevertFormState>(retryRevert, { kind: "idle" }, kindError, { typed: false });
  return (
    <form {...form} className="flex flex-col items-end gap-1">
      <input type="hidden" name="job" value={job} />
      <input type="hidden" name="requestId" value={requestId} />
      <Button type="submit" variant="destructive" disabled={pending || state.kind === "recorded"} className="press">
        {pending || state.kind === "recorded" ? <Spinner /> : <Undo2Icon />}
        Retry revert
      </Button>
      {state.kind === "error" ? (
        <p className="text-xs text-destructive-foreground" aria-live="polite">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

const WATCH_TITLE = {
  watching: "Watching main",
  window_passed: "The watch window ended",
  reverting: "Reverting",
  retrying: "Retrying the revert",
  green: "Main stayed green",
  expired: "The watch ended",
  red_preexisting: "Main was already red",
  reverted: "Reverted",
  revert_failed: "Main is red; the revert failed",
} as const;

function WatchPanel({ job, view }: { job: string; view: JobView }) {
  const can = jobActions(actsOf(view), useMe());
  const watch = view.merge.watch;
  if (view.stage !== "merged" || !watch) return null;
  const failed = watch.state === "revert_failed";
  const passed = watch.state === null && Date.now() >= watchUntil(watch).getTime();
  const title = passed ? "window_passed" : (watch.state ?? "watching");
  const detail = watch.state === null ? (passed ? null : "The factory reads main's checks at the merge for 60 minutes, and reverts the merge if it turned main red.") : watch.detail;
  const busy = (watch.state === null && !passed) || watch.state === "reverting" || watch.state === "retrying";
  return (
    <section aria-label="Watch" className={cn("flex flex-col gap-1 rounded-xl border px-3.5 py-2.5 text-[13px]", failed && "border-destructive/24 bg-destructive/6")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className={`flex items-center gap-1.5 font-medium ${failed ? "text-destructive-foreground" : ""}`}>
          {busy ? <Spinner className="size-3.5" /> : null}
          {WATCH_TITLE[title]}
          {watch.state === "reverted" && watch.revertNumber ? <span className="font-normal text-muted-foreground">#{watch.revertNumber}</span> : null}
        </p>
        {can.retryRevert === true ? <RetryRevertButton job={job} /> : null}
      </div>
      {detail ? <p className="break-words text-pretty text-muted-foreground">{detail}</p> : null}
      {failed && watch.retried ? <p className="text-pretty text-xs text-destructive-foreground">The retry failed too. Restore main by hand.</p> : null}
    </section>
  );
}

export function MergePanel({ job, view }: { job: string; view: JobView }) {
  const merge = jobActions(actsOf(view), useMe()).merge;
  if (view.stage === "merged") return <WatchPanel job={job} view={view} />;
  const { decision, merging, prState } = view.merge;
  if (view.stage !== "pr" || prState !== "open" || !decision) return null;
  const offer = "no" in merge ? null : merge;
  const tint = merging ? "" : decision.outcome === "handover" ? "border-warning/32 bg-warning/6" : offer ? "border-primary/24 bg-primary/5" : "";
  return (
    <section aria-label="Merge" className={cn("flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-[13px]", tint)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="font-medium">
            {merging ? "Merging" : OUTCOME_TITLE[decision.outcome]} <span className="font-mono text-xs font-normal text-muted-foreground">{decision.headSha.slice(0, 7)}</span>
          </p>
          {decision.outcome === "would_merge" && !merging ? <p className="text-pretty text-muted-foreground">Nothing blocks this merge. Autonomy is trial, so the factory waits for you.</p> : null}
        </div>
        {offer ? <MergeButton key={`${offer.headSha}:${merging ?? ""}`} job={job} headSha={offer.headSha} /> : "no" in merge && merge.no === "held_by" ? <Reason no={merge} className="max-w-64 text-right" /> : null}
      </div>
      {decision.blockers.length > 0 ? <ReasonList title="Blocks any merge" items={decision.blockers} tone="text-destructive-foreground" /> : null}
      {decision.reasons.length > 0 ? <ReasonList title={offer ? "Your Merge overrules" : "The factory does not merge on its own"} items={decision.reasons} tone="text-warning-foreground" /> : null}
    </section>
  );
}

function ReasonList({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <ul className={`flex flex-col gap-0.5 text-xs ${tone}`}>
        {items.map((item) => (
          <li key={item} className="break-words text-pretty">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
