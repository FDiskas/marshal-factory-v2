"use client";

import { type InboxItem, inboxOf, type ItemKey } from "@factory/core";
import { InboxIcon } from "lucide-react";
import { LayoutGroup, MotionConfig } from "motion/react";
import { useRef, useState } from "react";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useBoard } from "../../live/board-provider";
import { useNow } from "../../live/use-now";
import { useListKeys } from "../kit/use-list-keys";
import { groupsOf, KIND } from "./inbox-meta";
import { InboxRow } from "./inbox-row";

function InboxZero() {
  return (
    <Empty className="rounded-xl border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <InboxIcon />
        </EmptyMedia>
        <EmptyTitle>Inbox zero</EmptyTitle>
        <EmptyDescription>Nothing needs you. Questions, PRs to review, failed jobs and failed reverts show up here.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function InboxList() {
  const { cards, readAt } = useBoard();
  const now = useNow();
  const at = new Date(now ?? readAt);
  const groups = groupsOf(inboxOf(cards, at));
  const ordered: InboxItem[] = groups.flatMap((group) => group.items);
  const [expandedKey, setExpandedKey] = useState<ItemKey | null>(null);
  const expanded = ordered.some((item) => item.key === expandedKey) ? expandedKey : null;
  const titles = useRef(new Map<ItemKey, HTMLAnchorElement>());
  const { getItemProps, setActiveId } = useListKeys({
    ids: ordered.map((item) => item.key),
    onOpen: (key) => {
      if (key === expanded) titles.current.get(key)?.click();
      else setExpandedKey(key);
    },
    onEscape: () => setExpandedKey(null),
  });
  const toggle = (key: ItemKey) => {
    setActiveId(key);
    setExpandedKey(key === expanded ? null : key);
  };

  return (
    <section aria-label="Inbox items" className="@container flex flex-col gap-5">
      {ordered.length === 0 ? (
        <InboxZero />
      ) : (
        <MotionConfig reducedMotion="user">
          <LayoutGroup id="inbox">
            {groups.map((group) => (
              <div key={group.kind} className="flex flex-col gap-1">
                <h2 className="flex items-center gap-1.5 px-3 text-xs font-medium text-muted-foreground">
                  {KIND[group.kind].section}
                  <span className="tabular-nums text-muted-foreground/72">{group.items.length}</span>
                </h2>
                <ol className="flex flex-col">
                  {group.items.map((item) => (
                    <InboxRow key={item.key} item={item} now={now} at={at} expanded={item.key === expanded} onToggle={() => toggle(item.key)} titleRef={(link) => (link ? titles.current.set(item.key, link) : titles.current.delete(item.key))} itemProps={getItemProps(item.key)} />
                  ))}
                </ol>
              </div>
            ))}
          </LayoutGroup>
        </MotionConfig>
      )}
    </section>
  );
}
