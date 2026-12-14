"use client";

import { createContext, type ReactNode, use, useEffect, useState } from "react";
import { FormError } from "@/components/form-error";
import { LiveRefresh } from "@/components/kit/live-refresh";
import { kindError, useFormAction } from "@/components/kit/use-form-action";
import { AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogPopup, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { configureWebhook, type WebhookState } from "./actions";
import { WEBHOOK_WAIT_MS, webhookButton, webhookRunNote } from "./webhook-copy";

type Run = ReturnType<typeof useRun>;

function useRun() {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const run = useFormAction<WebhookState & { at?: number }>(
    async (previous, data) => {
      const result = await configureWebhook(previous, data);
      setRequestId(crypto.randomUUID());
      return { ...result, at: Date.now() };
    },
    { kind: "idle" },
    kindError,
    { typed: false },
  );
  return { ...run, requestId };
}

/** The button sits in the card's header and its result in the card's body, so both read one run. */
const RunContext = createContext<Run | null>(null);

export function WebhookRun({ children }: { children: ReactNode }) {
  return <RunContext value={useRun()}>{children}</RunContext>;
}

const useRunContext = () => {
  const run = use(RunContext);
  if (!run) throw new Error("the webhook button needs WebhookRun");
  return run;
};

/**
 * The first press configures at once. A rotate breaks GitHub's signed deliveries until GitHub holds the new secret, so it
 * asks first.
 */
export function WebhookButton({ secretStored, mark }: { secretStored: boolean; mark: string | null }) {
  const { form, pending, requestId } = useRunContext();
  const [confirming, setConfirming] = useState(false);
  const verb = webhookButton(secretStored);
  const fields = (
    <>
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="rotate" value={String(secretStored)} />
      <input type="hidden" name="mark" value={mark ?? ""} />
    </>
  );
  if (!secretStored) {
    return (
      <form {...form}>
        {fields}
        <Button type="submit" className="press" disabled={pending}>
          {pending ? <Spinner /> : null}
          {verb}
        </Button>
      </form>
    );
  }
  return (
    <>
      <Button type="button" variant="outline" className="press" disabled={pending} onClick={() => setConfirming(true)}>
        {pending ? <Spinner /> : null}
        {verb}
      </Button>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Rotate the webhook secret?</AlertDialogTitle>
            <AlertDialogDescription>The factory seals a new secret and hands it to GitHub. Until GitHub holds it, deliveries fail their signature check. The factory polls GitHub either way, so no work is lost.</AlertDialogDescription>
          </AlertDialogHeader>
          <form
            {...form}
            onSubmit={(event) => {
              form.onSubmit(event);
              setConfirming(false);
            }}
          >
            {fields}
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="ghost" />}>Keep the secret</AlertDialogClose>
              <Button type="submit">Rotate</Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}

/**
 * The last press's result, inside the Webhook card. While a run is under way the page re-reads until its secret lands,
 * which `mark` shows, or until WEBHOOK_WAIT_MS has passed.
 */
export function WebhookResult({ mark }: { mark: string | null }) {
  const { state } = useRunContext();
  const at = state.kind === "started" ? (state.at ?? 0) : 0;
  const [lateFor, setLateFor] = useState(0);
  useEffect(() => {
    if (at === 0) return;
    const timer = setTimeout(() => setLateFor(at), Math.max(0, at + WEBHOOK_WAIT_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [at]);
  if (state.kind === "error") return <FormError className="text-xs">{state.message}</FormError>;
  if (state.kind !== "started") return null;
  const note = webhookRunNote(state, mark, lateFor === at);
  return (
    <p role="status" className={note.failed ? "text-pretty text-destructive-foreground text-xs" : "text-pretty text-muted-foreground text-xs"} data-webhook-run={note.waiting ? "waiting" : note.failed ? "late" : "landed"}>
      <LiveRefresh active={note.waiting} forMs={WEBHOOK_WAIT_MS} />
      {note.text}
    </p>
  );
}
