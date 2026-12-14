"use client";

import { NEW_SECRET_NAME_MAX } from "@factory/core";
import { useId, useRef } from "react";
import { refusalProps, useFocusRefused } from "@/components/kit/field-refusal";
import { kindError, useFormAction } from "@/components/kit/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { saveSecret, type SecretState } from "../../app/(dashboard)/repos/actions";

/**
 * Saves one secret, or a new one when `name` is null. A refusal shows under the inputs, marks the field it names and keeps
 * what was typed. A save navigates to the card's notice, and the page remounts this form by its key, which clears the value.
 */
export function SecretForm({ repo, name, requestId }: { repo: string; name: string | null; requestId: string }) {
  const id = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const { state, pending, form } = useFormAction<SecretState>(saveSecret, { kind: "idle" }, kindError);
  useFocusRefused(formRef, state);
  const label = name ?? "a new secret";
  const errorId = `${id}-error`;
  return (
    <form ref={formRef} {...form} className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <input type="hidden" name="repo" value={repo} />
        <input type="hidden" name="requestId" value={requestId} />
        {name ? (
          <input type="hidden" name="name" value={name} />
        ) : (
          <Input
            name="name"
            required
            pattern="[A-Za-z_][A-Za-z0-9_]*"
            maxLength={NEW_SECRET_NAME_MAX}
            autoComplete="off"
            spellCheck={false}
            placeholder="NAME"
            aria-label={`Name of a new secret of ${repo}`}
            className="h-8 w-48 font-mono text-xs"
            {...refusalProps(state, "name", errorId)}
          />
        )}
        <Input
          name="value"
          type="password"
          required
          autoComplete="new-password"
          spellCheck={false}
          placeholder="Value"
          aria-label={`Value of ${label} of ${repo}`}
          className="h-8 w-56 font-mono text-xs"
          {...refusalProps(state, "value", errorId)}
        />
        <Button type="submit" variant="outline" size="sm" className="press" disabled={pending} aria-label={`Save ${label} of ${repo}`}>
          {pending ? <Spinner /> : null}
          Save
        </Button>
      </div>
      {state.kind === "error" ? (
        <p id={errorId} role="alert" className="text-pretty text-destructive-foreground text-xs">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
