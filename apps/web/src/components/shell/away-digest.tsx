"use client";

import { HistoryIcon } from "lucide-react";
import { useState } from "react";
import { SinceYouLeft, type SinceYouLeftRow } from "@/components/since-you-left";
import { Button } from "@/components/ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip";
import { formatUsd } from "../../live/format";
import { type Digest, isNews, sinceCaption } from "./away";
import { useAwayDigest } from "./use-away";

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** Only what moved: a row whose number held still is noise at a factory's volume. */
export function digestRows(digest: Digest): SinceYouLeftRow[] {
  const { needsYou, merged, failed, prs, usd } = digest;
  const rows: SinceYouLeftRow[] = [
    {
      id: "needs-you",
      label: "Needs you",
      href: "/inbox",
      good: "down",
      value: String(needsYou.now),
      delta: needsYou.now - needsYou.then,
      deltaText: signed(needsYou.now - needsYou.then),
      series: [needsYou.then, needsYou.now],
      words: `Needs you: ${needsYou.now}, was ${needsYou.then}`,
    },
    { id: "merged", label: "Merged", href: "/jobs?stage=merged", good: "up", value: String(merged.now), delta: merged.since, deltaText: signed(merged.since), series: merged.series, words: `Merged: ${merged.since} since you left, ${merged.now} on the board` },
    { id: "failed", label: "Failed", href: "/jobs?stage=failed", good: "down", value: String(failed.now), delta: failed.since, deltaText: signed(failed.since), series: failed.series, words: `Failed: ${failed.since} since you left, ${failed.now} on the board` },
    { id: "prs", label: "Open PRs", href: "/jobs", good: "up", value: String(prs.open), delta: prs.opened, deltaText: signed(prs.opened), series: [prs.open - prs.opened, prs.open], words: `Pull requests: ${prs.opened} opened since you left, ${prs.open} open` },
  ];
  if (usd && usd.added > 0)
    rows.push({ id: "spend", label: "Model spend", href: "/spend", good: "none", value: formatUsd(usd.now), delta: usd.added, deltaText: `+${formatUsd(usd.added)}`, series: [usd.now - usd.added, usd.now], words: `Model spend: ${formatUsd(usd.added)} since you left, ${formatUsd(usd.now)} on the board` });
  return rows.filter((row) => row.delta !== 0);
}

/** The "while you were away" button: shown only while something moved since the last visit. */
export function AwayButton({ side, onNavigate }: { side: "right" | "top"; onNavigate?: (() => void) | undefined }) {
  const { digest, markSeen } = useAwayDigest();
  const [open, setOpen] = useState(false);
  if (digest === null || !isNews(digest)) return null;
  const label = "While you were away";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip disabled={open}>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button aria-label={label} data-away-button className="relative" size="icon-sm" variant="ghost">
                  <HistoryIcon />
                  <span aria-hidden className="absolute top-1 right-1 size-1.5 rounded-full bg-primary ring-2 ring-background" />
                </Button>
              }
            />
          }
        />
        <TooltipPopup side={side} sideOffset={8}>
          {label}
        </TooltipPopup>
      </Tooltip>
      <PopoverPopup side={side} align="end" sideOffset={8} className="w-88 [--viewport-inline-padding:--spacing(2)]">
        <SinceYouLeft
          caption={sinceCaption(digest.since, digest.at)}
          rows={digestRows(digest)}
          onNavigate={() => {
            setOpen(false);
            onNavigate?.();
          }}
          action={
            <Button size="xs" variant="ghost" className="-me-1 text-muted-foreground" onClick={markSeen}>
              Mark seen
            </Button>
          }
        />
      </PopoverPopup>
    </Popover>
  );
}
