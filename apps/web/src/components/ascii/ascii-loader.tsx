"use client";

import { cn } from "@/lib/utils";
import { COMET_STILL, cometFrame } from "./frames";
import { useFrame } from "./use-frame";

/** A braille comet with a visible label, announced once as a polite status. */
export function AsciiLoader({ label, className }: { label: string; className?: string }) {
  const frame = useFrame(16, COMET_STILL);
  return (
    <span role="status" className={cn("inline-flex items-center gap-2 text-xs text-muted-foreground", className)}>
      <span aria-hidden className="ascii-glyphs">
        {cometFrame(frame)}
      </span>
      {label}
    </span>
  );
}
