"use client";

import { motion } from "motion/react";
import { useSyncExternalStore } from "react";
import { GooOrb } from "./goo-orb";
import { type DayPart, dayPartAt } from "./home-model";

const noSubscribe = () => () => {};

const HELLO: Record<DayPart, string> = { night: "Hello", morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening" };

/** The server cannot know the owner's clock, so it says Hello and the browser swaps in the part of the day before the fade-in shows it. */
export function Greeting({ login, busy = false }: { login: string; busy?: boolean }) {
  const hello = useSyncExternalStore(noSubscribe, () => HELLO[dayPartAt(new Date().getHours())], () => "Hello");
  return (
    <motion.div className="mb-8 flex flex-col items-center gap-5 text-center" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", duration: 0.4, bounce: 0 }}>
      <GooOrb size={48} busy={busy} />
      <h2 className="text-balance font-medium text-2xl tracking-tight md:text-[1.875rem] md:leading-tight">
        {hello}, {login}
      </h2>
    </motion.div>
  );
}
