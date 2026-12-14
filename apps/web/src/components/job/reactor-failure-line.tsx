import { isReactorStuck, type ReactorFailure, reactorFailureText } from "@factory/core";
import { LocalTime } from "@/components/local-time";

export const stuckFailure = (failure: ReactorFailure | null): ReactorFailure | null => (failure && isReactorStuck(failure) ? failure : null);

/** The job page's line for a job the factory keeps failing to advance, or an effect it gave up on. */
export function ReactorFailureLine({ failure }: { failure: ReactorFailure }) {
  return (
    <section aria-label="Factory failure" className="flex flex-col gap-1 rounded-xl border border-destructive/24 bg-destructive/6 px-3.5 py-2.5 text-[13px]">
      <p className="text-pretty break-words font-medium text-destructive-foreground">{reactorFailureText(failure)}</p>
      {failure.retryAt ? (
        <p className="text-muted-foreground text-xs">
          {failure.n} failed runs in a row since <LocalTime iso={failure.since.toISOString()} className="tabular-nums" />. The next try is at <LocalTime iso={failure.retryAt.toISOString()} className="tabular-nums" />.
        </p>
      ) : (
        <p className="text-muted-foreground text-xs">The factory does not try this again in this attempt.</p>
      )}
    </section>
  );
}
