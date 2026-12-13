"use client";

import { type BoardCard, type InboxItem, jobPath } from "@factory/core";
import { ArrowRightIcon } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import Link from "next/link";
import type { ReactNode, Ref } from "react";
import { FLAT_LINE } from "@/components/ascii/art";
import { STAGE_META } from "@/components/board/stage-meta";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { homeOf, NEEDS_LABEL, shortAge } from "./home-model";

const NEEDS_SHOWN = 8;
const RUNNING_SHOWN = 8;
const spring = { type: "spring", duration: 0.3, bounce: 0 } as const;

export function HomeLists() {
  const { cards, readAt } = useBoard();
  const now = useNow() ?? readAt;
  const view = homeOf(cards, new Date(now));
  return (
    <MotionConfig reducedMotion="user">
      <Section id="needs-you" title="Needs you" count={view.needsYou.length} more={view.needsYou.length > NEEDS_SHOWN ? { href: "/inbox", label: `All ${view.needsYou.length} in Inbox` } : null} empty="Nothing needs you.">
        {view.needsYou.slice(0, NEEDS_SHOWN).map((item) => (
          <NeedsRow key={item.key} item={item} now={now} />
        ))}
      </Section>
      <Section id="running" title="Running" count={view.running.length} more={view.running.length > RUNNING_SHOWN ? { href: "/jobs", label: `All ${view.running.length} on Jobs` } : null} empty="Nothing running.">
        {view.running.slice(0, RUNNING_SHOWN).map((card) => (
          <RunningRow key={card.id} card={card} now={now} />
        ))}
      </Section>
    </MotionConfig>
  );
}

function Section({ id, title, count, more, empty, children }: { id: string; title: string; count: number; more: { href: string; label: string } | null; empty: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <header className="flex h-6 items-center gap-2 text-[13px]">
        <h2 id={id} className="font-medium">
          {title}
        </h2>
        <span className="text-muted-foreground text-xs tabular-nums">{count}</span>
        {more ? (
          <Link href={more.href} className="ms-auto inline-flex items-center gap-1 text-muted-foreground text-xs transition-colors hover:text-foreground">
            {more.label}
            <ArrowRightIcon aria-hidden className="size-3" />
          </Link>
        ) : null}
      </header>
      {count === 0 ? (
        <p className="flex h-10 items-center gap-2.5 rounded-lg border border-dashed px-3 text-[13px] text-muted-foreground">
          <span aria-hidden className="ascii-glyphs text-muted-foreground opacity-72">
            {FLAT_LINE}
          </span>
          {empty}
        </p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border">
          <AnimatePresence initial={false} mode="popLayout">
            {children}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}

// AnimatePresence in popLayout mode measures an exiting row through the ref it passes to each child.
function Row({ ref, href, title, children }: { ref?: Ref<HTMLLIElement>; href: string; title: string; children: ReactNode }) {
  return (
    <motion.li ref={ref} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={spring}>
      <Link href={href} title={title} className="flex h-10 items-center gap-3 px-3 text-[13px] outline-none transition-colors hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        {children}
      </Link>
    </motion.li>
  );
}

function Title({ card }: { card: BoardCard }) {
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-2">
      <span className="truncate font-medium">{card.title}</span>
      <span className="hidden min-w-0 max-w-[40%] shrink truncate font-mono text-muted-foreground text-xs sm:inline">{card.repo}</span>
    </span>
  );
}

function NeedsRow({ ref, item, now }: { ref?: Ref<HTMLLIElement>; item: InboxItem; now: number }) {
  const { label, tone } = NEEDS_LABEL[item.kind];
  return (
    <Row ref={ref} href={jobPath(item.card.id)} title={item.card.title}>
      <span className="flex w-24 shrink-0">
        <Badge variant={tone}>{label}</Badge>
      </span>
      <Title card={item.card} />
      <span className="shrink-0 text-muted-foreground text-xs tabular-nums">{shortAge(now - item.since.getTime())}</span>
    </Row>
  );
}

function RunningRow({ ref, card, now }: { ref?: Ref<HTMLLIElement>; card: BoardCard; now: number }) {
  const meta = STAGE_META[card.stage];
  return (
    <Row ref={ref} href={jobPath(card.id)} title={card.title}>
      <span className="flex w-28 shrink-0 items-center gap-2 text-muted-foreground text-xs">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", meta.dot, card.live && "animate-pulse")} />
        <span className="truncate">{meta.label}</span>
      </span>
      <Title card={card} />
      <span className="shrink-0 text-muted-foreground text-xs tabular-nums" title="Time in stage">
        {shortAge(now - card.stageAt.getTime())}
      </span>
    </Row>
  );
}
