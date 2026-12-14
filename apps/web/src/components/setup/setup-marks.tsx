import { CheckIcon } from "lucide-react";

/** A GitHub call that failed: what could not be read in a sentence, the raw reason muted below it. */
export function Unreachable({ what, error }: { what: string; error: string }) {
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      <p className="text-destructive-foreground">{what} Reload to try again.</p>
      <p className="text-muted-foreground text-xs">Details: {error}</p>
    </div>
  );
}

/** A checklist mark: a tinted check when the item holds, a dashed ring while it is still to do. */
export function CheckMark({ ok }: { ok: boolean }) {
  return ok ? (
    <span aria-hidden className="flex size-4 shrink-0 items-center justify-center rounded-full bg-success/12 text-success-foreground">
      <CheckIcon className="size-2.5" />
    </span>
  ) : (
    <span aria-hidden className="size-4 shrink-0 rounded-full border border-warning/60 border-dashed" />
  );
}
