"use client";

import { cn } from "@/lib/utils";
import { sweepFrame, sweepStill } from "./frames";
import { useFrame } from "./use-frame";

const CELLS = 14;

/** A decorative indeterminate bar. The caller states what is in progress in text. */
export function AsciiSweep({ className }: { className?: string }) {
  const frame = useFrame(10, sweepStill(CELLS));
  return (
    <span aria-hidden className={cn("ascii-glyphs text-muted-foreground opacity-72", className)}>
      {sweepFrame(frame, CELLS)}
    </span>
  );
}
