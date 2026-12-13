"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";
import { COMET_STILL, cometFrame } from "./frames";
import { useFrame } from "./use-frame";

/** A braille comet beside a visible label. The caller owns the live region that announces it. */
export function AsciiLoader({ label, className }: { label: string; className?: string }) {
  const glyphs = useRef<HTMLSpanElement>(null);
  const frame = useFrame(16, COMET_STILL, glyphs);
  return (
    <span className={cn("inline-flex items-center gap-2 text-xs text-muted-foreground", className)}>
      <span ref={glyphs} aria-hidden className="ascii-glyphs">
        {cometFrame(frame)}
      </span>
      {label}
    </span>
  );
}
