"use client";

import { FilterIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";

/** devl's header funnel. A dot marks it while a filter applies to the layout on screen. */
export function FilterPopover({ active, children }: { active: number; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger render={<Button aria-label={active > 0 ? `Filter, ${active} active` : "Filter"} size="icon-sm" variant="ghost" className="relative data-popup-open:bg-accent" />}>
        <FilterIcon />
        {active > 0 ? <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-primary ring-2 ring-background" /> : null}
      </PopoverTrigger>
      <PopoverPopup align="end" className="w-80">
        {children}
      </PopoverPopup>
    </Popover>
  );
}
