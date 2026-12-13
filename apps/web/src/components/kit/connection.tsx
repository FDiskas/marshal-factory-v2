import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ConnectionTone = "on" | "partial" | "off" | "failed";

const DOT: Record<ConnectionTone, string> = { on: "bg-success", partial: "bg-warning", off: "bg-muted-foreground/40", failed: "bg-destructive" };

/** The square mark at the start of a connection: the service's initial, dimmed while it is off. */
export function ConnectionMark({ label, tone, className }: { label: string; tone: ConnectionTone; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-xl bg-foreground font-semibold text-background text-sm shadow-xs/5 transition-opacity duration-300",
        tone === "off" && "opacity-40",
        className,
      )}
    >
      {label.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Mark, name, a dot with one status line, and the controls on the right. Used as a card header or as a row. */
/** `mark` names the initial when `label` is not plain text. */
export function ConnectionHeader({ id, label, mark, tone, status, children, className }: { id?: string; label: ReactNode; mark?: string; tone: ConnectionTone; status: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 p-4", className)}>
      <ConnectionMark label={mark ?? (typeof label === "string" ? label : "?")} tone={tone} />
      <div className="min-w-0 flex-1 basis-40">
        <h3 className="truncate font-medium text-sm" id={id}>
          {label}
        </h3>
        <p className="flex items-start gap-1.5 text-muted-foreground text-xs">
          <span className={cn("mt-1.5 size-1.5 shrink-0 rounded-full transition-colors", DOT[tone])} />
          <span className="line-clamp-2 text-pretty">{status}</span>
        </p>
      </div>
      {children ? <div className="ms-auto flex max-w-full flex-wrap items-center justify-end gap-2">{children}</div> : null}
    </div>
  );
}

/** A connection card: header, an optional body of fields, and a muted footer line with its trailing control. */
export function ConnectionCard({ header, children, footer, footerAction, className, ...rest }: { header: ReactNode; footer?: ReactNode; footerAction?: ReactNode } & ComponentProps<"section">) {
  return (
    <section className={cn("relative w-full overflow-hidden rounded-2xl border bg-card text-card-foreground shadow-xs/5", className)} {...rest}>
      {header}
      {children ? <div className="flex flex-col gap-5 border-t p-4">{children}</div> : null}
      {footer || footerAction ? (
        <footer className="flex min-h-14 items-center gap-3 border-t bg-muted/40 px-4 py-2">
          <p className="min-w-0 flex-1 truncate text-muted-foreground text-xs">{footer}</p>
          {footerAction}
        </footer>
      ) : null}
    </section>
  );
}
