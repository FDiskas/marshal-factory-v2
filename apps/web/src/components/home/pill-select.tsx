import { ChevronDownIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

/**
 * A native select drawn as a borderless toolbar pill. Native, so phones get their own picker
 * and the verify checks keep `selectOption` and `inputValue` on the `Repository`, `Harness` and `Model` comboboxes.
 */
export function PillSelect({ className, label, id, ...props }: Omit<ComponentProps<"select">, "id"> & { id: string; label: string }) {
  return (
    <span className={cn("relative inline-flex min-w-0 shrink items-center", className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        className="field-sizing-content h-8 min-w-0 max-w-full cursor-pointer appearance-none truncate rounded-full border border-transparent bg-transparent ps-3 pe-7 text-[13px] text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-64"
        {...props}
      />
      <ChevronDownIcon aria-hidden className="pointer-events-none absolute end-2.5 size-3.5 text-muted-foreground/72" />
    </span>
  );
}

export function PillOption(props: ComponentProps<"option">) {
  return <option className="bg-[Canvas] text-[CanvasText]" {...props} />;
}
