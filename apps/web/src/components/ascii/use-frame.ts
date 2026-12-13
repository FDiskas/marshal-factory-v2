"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribe = (change: () => void) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
};
const prefersReduced = () => window.matchMedia(REDUCED).matches;
const onServer = () => true;

/**
 * A frame counter at `fps`, driven by animation frames so it stops in hidden tabs.
 * It holds `still` on the server, before hydration, and under reduced motion.
 */
export function useFrame(fps: number, still: number): number {
  const reduced = useSyncExternalStore(subscribe, prefersReduced, onServer);
  const [frame, setFrame] = useState(still);
  useEffect(() => {
    if (reduced) return;
    let request = 0;
    const start = performance.now();
    const tick = (now: number) => {
      setFrame(still + Math.floor(((now - start) * fps) / 1000));
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [fps, still, reduced]);
  return reduced ? still : frame;
}
