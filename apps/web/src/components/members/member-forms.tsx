"use client";

import { CheckIcon, CopyIcon, EllipsisIcon, UserMinusIcon } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useState } from "react";
import { LocalTime } from "@/components/local-time";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogPopup,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FormError } from "@/components/form-error";
import { kindError, useFormAction } from "@/components/kit/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { invite, type InviteState, remove, type RemoveState } from "../../app/(dashboard)/settings/members/actions";

const easeOut = [0.23, 1, 0.32, 1] as const;
const press = "transition-[color,background-color,box-shadow,scale] duration-150 ease-out active:scale-[0.97]";

function useInvite(onInvited?: () => void) {
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const { state, pending, form } = useFormAction(
    async (previous: InviteState, data: FormData) => {
      const next = await invite(previous, data);
      setRequestId(crypto.randomUUID());
      if (next.kind === "invited") onInvited?.();
      return next;
    },
    { kind: "idle" },
    kindError,
  );
  return { requestId, state, form, pending };
}

function InviteLink({ login, path, expiresAt }: { login: string; path: string; expiresAt: string }) {
  const [copied, setCopied] = useState(false);
  const reduce = useReducedMotion();
  const link = new URL(path, window.location.origin).toString();
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1_500);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <motion.div
      animate={{ opacity: 1, y: 0 }}
      className="flex basis-full flex-col gap-2 rounded-xl border bg-card p-3 text-left"
      data-invite-for={login}
      initial={reduce ? false : { opacity: 0, y: 6 }}
      role="status"
      transition={{ duration: 0.2, ease: easeOut }}
    >
      <span className="font-medium text-sm">Send this link to {login}. It is shown only now.</span>
      <div className="flex gap-2">
        <Input readOnly value={link} aria-label={`Invite link for ${login}`} data-testid="invite-link" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          className={cn(press, "min-w-24 shrink-0")}
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => setCopied(true));
          }}
        >
          {copied ? <CheckIcon className="text-success-foreground" /> : <CopyIcon />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <span className="text-muted-foreground text-xs">It admits the GitHub account {login} once, until <LocalTime iso={new Date(expiresAt).toISOString()} />.</span>
    </motion.div>
  );
}

export function InviteForm() {
  const id = useId();
  const [login, setLogin] = useState("");
  // Cleared on success, so a second click cannot re-invite the login and void the link shown only now.
  const { requestId, state, form, pending } = useInvite(() => setLogin(""));
  return (
    <form {...form} className="flex flex-col gap-3" aria-label="Invite a member">
      <input type="hidden" name="requestId" value={requestId} />
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <Input
            aria-describedby={state.kind === "error" ? `${id}-error` : undefined}
            aria-invalid={state.kind === "error" ? true : undefined}
            aria-label="GitHub login"
            autoComplete="off"
            name="login"
            onChange={(event) => setLogin(event.target.value)}
            placeholder="GitHub login, like hubot"
            required
            spellCheck={false}
            value={login}
          />
          {state.kind === "error" ? (
            <p className="px-0.5 text-destructive-foreground text-xs" id={`${id}-error`}>
              {state.message}
            </p>
          ) : null}
        </div>
        <Button className={press} disabled={pending || !login.trim()} type="submit">
          {pending ? <Spinner /> : null}
          Invite
        </Button>
      </div>
      {state.kind === "invited" ? <InviteLink login={state.login} path={state.path} expiresAt={state.expiresAt} /> : null}
    </form>
  );
}

/**
 * A pending invite's controls and their result. The buttons sit in the row's action group, and the new link panel takes
 * the row's full width below. A new link voids the old one at once, so it asks first.
 */
export function InviteActions({ login, revocable }: { login: string; revocable: boolean }) {
  const { requestId, state, form, pending } = useInvite();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <div className="ms-11 flex flex-wrap items-center gap-1.5 sm:ms-auto">
        <Button type="button" variant="outline" size="sm" className={cn(press, "min-w-[5.5rem]")} disabled={pending} onClick={() => setConfirming(true)}>
          {pending ? <Spinner /> : null}
          New link
        </Button>
        {revocable ? <RevokeButton login={login} /> : null}
      </div>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Make a new link for {login}?</AlertDialogTitle>
            <AlertDialogDescription>The link you sent {login} stops working at once. The new one is shown only once.</AlertDialogDescription>
          </AlertDialogHeader>
          <form
            {...form}
            onSubmit={(event) => {
              form.onSubmit(event);
              setConfirming(false);
            }}
          >
            <input type="hidden" name="login" value={login} />
            <input type="hidden" name="requestId" value={requestId} />
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="ghost" />}>Keep the old link</AlertDialogClose>
              <Button type="submit">New link</Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogPopup>
      </AlertDialog>
      {state.kind === "invited" ? <InviteLink login={state.login} path={state.path} expiresAt={state.expiresAt} /> : null}
      {state.kind === "error" ? <FormError className="basis-full text-xs">{state.message}</FormError> : null}
    </>
  );
}

const REMOVE_COPY = {
  invited: { button: "Revoke", title: "Revoke the invite", body: "The link stops working. You can invite this login again later." },
  active: { button: "Remove", title: "Remove the member", body: "They are signed out now and cannot sign in again. Every job they drive is handed back to the agent." },
} as const;

function RemoveDialog({ login, state, open, onOpenChange }: { login: string; state: keyof typeof REMOVE_COPY; open: boolean; onOpenChange: (open: boolean) => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const { state: result, form: removeForm } = useFormAction<RemoveState>(remove, { kind: "idle" }, kindError);
  const copy = REMOVE_COPY[state];
  return (
    <>
      <AlertDialog onOpenChange={onOpenChange} open={open}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {copy.title} for {login}?
            </AlertDialogTitle>
            <AlertDialogDescription>{copy.body}</AlertDialogDescription>
          </AlertDialogHeader>
          <form
            {...removeForm}
            onSubmit={(event) => {
              onOpenChange(false);
              removeForm.onSubmit(event);
            }}
          >
            <input type="hidden" name="login" value={login} />
            <input type="hidden" name="requestId" value={requestId} />
            <AlertDialogFooter>
              <AlertDialogClose render={<Button variant="ghost" />}>Keep</AlertDialogClose>
              <Button type="submit" variant="destructive">
                {copy.button}
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogPopup>
      </AlertDialog>
      {result.kind === "error" ? <p className="basis-full text-destructive-foreground text-xs">{result.message}</p> : null}
    </>
  );
}

/** The ellipsis menu on a member's row. Its one item asks before it removes. */
export function MemberMenu({ login }: { login: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Menu>
        <MenuTrigger render={<Button aria-label={`Actions for ${login}`} className={cn("col-start-2 row-start-1 justify-self-end sm:col-start-auto sm:row-start-auto", press)} size="icon-sm" variant="ghost" />}>
          <EllipsisIcon />
        </MenuTrigger>
        <MenuPopup align="end" className="w-52">
          <MenuItem onClick={() => setOpen(true)} variant="destructive">
            <UserMinusIcon />
            Remove
          </MenuItem>
        </MenuPopup>
      </Menu>
      <RemoveDialog login={login} state="active" open={open} onOpenChange={setOpen} />
    </>
  );
}

export function RevokeButton({ login }: { login: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button className={press} onClick={() => setOpen(true)} size="sm" variant="ghost">
        Revoke
      </Button>
      <RemoveDialog login={login} state="invited" open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Fades rows in and out as seats move between lists after a server action. */
export function SeatList({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <ul aria-label={label}>
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </ul>
  );
}

export function SeatRow({ login, state, children }: { login: string; state: string; children: React.ReactNode }) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      animate={{ opacity: 1, height: "auto" }}
      className="overflow-hidden border-b last:border-b-0"
      data-login={login}
      data-state={state}
      exit={{ opacity: 0, height: 0 }}
      initial={reduce ? false : { opacity: 0, height: 0 }}
      transition={reduce ? { duration: 0 } : { duration: 0.22, ease: easeOut }}
    >
      {children}
    </motion.li>
  );
}
