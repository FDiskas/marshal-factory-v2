import { PERIOD_PRESETS } from "@factory/core";
import type { ReactNode } from "react";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import type { PeriodChoice } from "../list-query";

/** Keyed by `value`, so a soft navigation to new filters resets the select instead of keeping the old pick. `compact` hides the label for a one-line filter bar; the select's "Any …" option names it on screen and the label still names it for a screen reader. */
export function FilterSelect({ name, label, value, compact = false, children }: { name: string; label: string; value: string; compact?: boolean; children: ReactNode }) {
  return (
    <Field className={cn("w-auto", compact && "shrink-0")}>
      <FieldLabel htmlFor={`filter-${name}`} className={cn(compact && "sr-only")}>
        {label}
      </FieldLabel>
      <NativeSelect key={value} id={`filter-${name}`} name={name} defaultValue={value} size="sm" className={cn(compact && "text-xs sm:text-xs")}>
        {children}
      </NativeSelect>
    </Field>
  );
}

function DateField({ name, label, value, compact }: { name: string; label: string; value: string | undefined; compact: boolean }) {
  return (
    <Field className={cn("w-auto", compact && "hidden shrink-0 group-has-[option[value=custom]:checked]/period:flex")}>
      <FieldLabel htmlFor={`filter-${name}`} className={cn(compact && "sr-only")}>
        {label}
      </FieldLabel>
      <Input key={value} id={`filter-${name}`} name={name} type="date" defaultValue={value} className={cn("h-7", compact && "w-36 text-xs sm:text-xs")} />
    </Field>
  );
}

/** In a `compact` bar the From and To fields show only while Custom range is picked. */
export function PeriodFields({ choice, from, to, all, compact = false }: { choice: PeriodChoice; from: string | undefined; to: string | undefined; all: string | null; compact?: boolean }) {
  const fields = (
    <>
      <FilterSelect name="period" label="Period" value={choice === "all" ? "" : choice} compact={compact}>
        {all === null ? null : <NativeSelectOption value="">{all}</NativeSelectOption>}
        {Object.entries(PERIOD_PRESETS).map(([id, { label }]) => (
          <NativeSelectOption key={id} value={id}>
            {label}
          </NativeSelectOption>
        ))}
        <NativeSelectOption value="custom">Custom range</NativeSelectOption>
      </FilterSelect>
      <DateField name="from" label="From" value={from} compact={compact} />
      <DateField name="to" label="To" value={to} compact={compact} />
    </>
  );
  return compact ? <div className="group/period flex shrink-0 items-center gap-2">{fields}</div> : fields;
}
