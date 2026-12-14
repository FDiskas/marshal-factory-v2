"use client";

import { type RefObject, useEffect } from "react";

/** A refusal that names the input it is about, by that input's `name`. */
export type FieldRefusal<F extends string = string> = { kind: "error"; message: string; field?: F };

const refusedField = (state: { kind: string }): string | undefined => (state.kind === "error" ? (state as FieldRefusal).field : undefined);

/**
 * The props that tie an input to the refusal about it: `aria-invalid`, and `aria-describedby` pointing at the message.
 * `describedBy` keeps the input's own help in the description.
 */
export function refusalProps(state: { kind: string }, field: string, messageId: string, describedBy?: string) {
  const refused = refusedField(state) === field;
  return {
    "aria-invalid": refused || undefined,
    "aria-describedby": [describedBy, refused ? messageId : null].filter(Boolean).join(" ") || undefined,
  } as const;
}

/** Moves focus to the input a fresh refusal names, so the owner lands on what to fix. */
export function useFocusRefused(form: RefObject<HTMLFormElement | null>, state: { kind: string }) {
  const field = refusedField(state);
  useEffect(() => {
    if (!field) return;
    const input = form.current?.elements.namedItem(field);
    if (input instanceof HTMLElement) input.focus();
  }, [form, state, field]);
}
