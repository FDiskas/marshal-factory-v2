"use client";

import { unstable_rethrow } from "next/navigation";
import { type FormEvent, startTransition, useActionState } from "react";

export const UNREACHABLE = "Could not reach the factory. Your input is kept, so try again.";
export const SERVER_FAILED = "The factory could not finish that. Your input is kept, so try again.";

/** Builds a form's own error state, for a request that failed before the action could return one. */
export type Failure<S> = (message: string) => S;

/** For the states shaped `{ kind: "error"; message }`. */
export const kindError = <S extends { kind: string }>(message: string): S => ({ kind: "error", message }) as unknown as S;

/** For the states shaped `{ error: string | null }`. */
export const fieldError = <S extends { error: string | null }>(message: string) => ({ error: message }) as S;

/** fetch rejects with a TypeError when the request never reached the server. */
export const failureMessage = (error: unknown) => (error instanceof TypeError ? UNREACHABLE : SERVER_FAILED);

/** A thrown action (offline, a 500, a redeploy) becomes the form's own error state instead of reaching an error boundary. Redirects and notFound still navigate. */
export function reachable<S, P>(action: (previous: S, payload: P) => Promise<S>, failure: Failure<NoInfer<S>>): (previous: S, payload: P) => Promise<S> {
  return async (previous, payload) => {
    try {
      return await action(previous, payload);
    } catch (error) {
      unstable_rethrow(error);
      return failure(failureMessage(error));
    }
  };
}

/**
 * useActionState for a form whose typed input must survive a failure. React resets a form after its action runs,
 * whatever the action returned, so this submits through onSubmit, which skips that reset. A form that should empty on
 * success clears its own state, as a controlled field must anyway. Spread `form` onto the <form>.
 */
export function useFormAction<S>(action: (previous: S, form: FormData) => Promise<S>, initial: S, failure: Failure<NoInfer<S>>) {
  // A state type parameter stays unresolved inside Awaited<S>; every form state here is a plain object, never a promise.
  const [state, dispatch, pending] = useActionState(reachable(action, failure) as (previous: Awaited<S>, form: FormData) => Promise<S>, initial as Awaited<S>);
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(data));
  };
  return { state: state as S, pending, dispatch, form: { action: dispatch, onSubmit } };
}
