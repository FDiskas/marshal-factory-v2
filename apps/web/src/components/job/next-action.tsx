"use client";

import { type JobActions, jobActions } from "@factory/core";
import { useState } from "react";
import { type AnswerDraft, JobControls, MergePanel, PrControls, QuestionCard } from "@/app/(dashboard)/jobs/[id]/controls";
import { useMe } from "@/components/me";
import { actsOf, canInterrupt, driverOfView, isStopping, type JobView, latestTurn, messageRoute, openQuestion } from "../../live/timeline";
import { DriverBar } from "./driver-bar";
import { RetryPanel } from "./retry-form";

/** The one thing the job page leads with, most urgent first. */
export type Focus = "question" | "merge" | "pr_failed" | "retry" | "controls";

const steerable = (offer: JobActions["steer"]) => offer === true || offer.no === "held_by";

/** Whether the message box or Interrupt has anything to offer this person, a disabled box with the holder's name included. */
export const controlsApply = (view: JobView, can: JobActions): boolean =>
  isStopping(view) || (messageRoute(view) !== null && steerable(can.steer)) || (canInterrupt(view) && steerable(can.interrupt));

export function focusOf(view: JobView, can: JobActions): Focus | null {
  if (isStopping(view)) return "controls";
  if (openQuestion(view)) return "question";
  if ((view.stage === "merged" && view.merge.watch) || (view.stage === "pr" && view.merge.prState === "open" && view.merge.decision)) return "merge";
  if (view.stage !== "failed" && latestTurn(view)?.pr?.result?.kind === "failed") return "pr_failed";
  if (view.stage === "failed") return "retry";
  if (controlsApply(view, can)) return "controls";
  return null;
}

/** An unsent answer moved into the message box, with the question it was typed for. */
interface Carried {
  question: string;
  text: string;
}

/**
 * The answer the question card holds, and the one rule for keeping it: when the very question it was typed for closes
 * while the card shows it, and this tab sent no answer, the text moves into the message box on this page. Nothing
 * outlives the page: a steer never fills a question, and an answer this tab sent never comes back.
 */
export function useAnswerHandoff(question: string | null, shown: boolean): { onDraft: (draft: AnswerDraft) => void; carried: Carried | null } {
  const [draft, setDraft] = useState<AnswerDraft | null>(null);
  const [carried, setCarried] = useState<Carried | null>(null);
  const [seen, setSeen] = useState({ question, shown });
  if (seen.question !== question || seen.shown !== shown) {
    setSeen({ question, shown });
    const closed = seen.question !== null && seen.question !== question;
    const keep = closed && seen.shown && draft !== null && draft.question === seen.question && !draft.sent && draft.text.trim() !== "";
    setCarried(keep ? { question: draft.question, text: draft.text } : null);
    setDraft(null);
  }
  return { onDraft: setDraft, carried };
}

/** The hold strip when someone drives the job, then the panel of its focus. */
export function NextAction({ job, view }: { job: string; view: JobView }) {
  const can = jobActions(actsOf(view), useMe());
  const focus = focusOf(view, can);
  const handoff = useAnswerHandoff(openQuestion(view)?.id ?? null, focus === "question");
  const held = driverOfView(view) !== null;
  if (!held && focus === null) return null;
  return (
    <div className="flex flex-col gap-2">
      {held ? <DriverBar job={job} view={view} /> : null}
      <FocusPanel job={job} view={view} focus={focus} can={can} handoff={handoff} />
    </div>
  );
}

function FocusPanel({ job, view, focus, can, handoff }: { job: string; view: JobView; focus: Focus | null; can: JobActions; handoff: ReturnType<typeof useAnswerHandoff> }) {
  switch (focus) {
    case "question": {
      const question = openQuestion(view)!;
      return <QuestionCard key={question.id} job={job} question={question} answered={view.answers[question.id]} blocked={can.answer !== true && can.answer.no === "held_by" ? can.answer : null} onDraft={handoff.onDraft} />;
    }
    case "merge":
      return <MergePanel job={job} view={view} />;
    case "pr_failed":
      return <PrControls view={view} />;
    case "retry":
      return <RetryPanel job={job} view={view} />;
    case "controls":
      return <JobControls key={handoff.carried?.question} job={job} view={view} carried={handoff.carried?.text ?? null} />;
    case null:
      return null;
  }
}
