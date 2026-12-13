"use client";

import { type InboxItem, inboxOf, type ItemKey } from "@factory/core";
import { LayoutGroup, MotionConfig } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { EMPTY_TRAY } from "@/components/ascii/art";
import { AsciiArt } from "@/components/ascii/ascii-art";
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
        <EmptyMedia className="mb-5">
          <AsciiArt art={EMPTY_TRAY} className="text-xs text-muted-foreground/72" />
        </EmptyMedia>
        <EmptyTitle>Inbox zero</EmptyTitle>
        <EmptyDescription>Nothing needs you. Questions, PRs to review, failed jobs and failed reverts show up here.</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

// Focus is lost when it sat on the body, in a removed row, or in a panel that is collapsing.
function focusLost(list: HTMLElement): boolean {
  const focused = document.activeElement;
  if (focused === null || focused === document.body || !focused.isConnected) return true;
  return list.contains(focused) && focused.closest("[inert]") !== null;
}

export function InboxList() {
  const { cards, readAt } = useBoard();
  const now = useNow();
  const at = new Date(now ?? readAt);
  const groups = groupsOf(inboxOf(cards, at));
  const ordered: InboxItem[] = groups.flatMap((group) => group.items);
  const listed = (key: ItemKey) => ordered.some((item) => item.key === key);
  const [expanded, setExpanded] = useState<ItemKey | null>(null);
  // Rows opened before stay mounted while collapsed, so their drafts survive.
  const [opened, setOpened] = useState<readonly ItemKey[]>([]);
  if (expanded !== null && !listed(expanded)) setExpanded(null);
  if (opened.some((key) => !listed(key))) setOpened(opened.filter(listed));
  const expand = (key: ItemKey | null) => {
    setExpanded(key);
    if (key !== null) setOpened((keys) => (keys.includes(key) ? keys : [...keys, key]));
  };

  const list = useRef<HTMLElement>(null);
  const titles = useRef(new Map<ItemKey, HTMLAnchorElement>());
  const rows = useRef(new Map<ItemKey, HTMLElement>());
  const refocus = useRef(false);
  const { activeId, getItemProps, setActiveId } = useListKeys({
    ids: ordered.map((item) => item.key),
    onOpen: (key) => {
      if (key === expanded) titles.current.get(key)?.click();
      else expand(key);
    },
    onEscape: () => {
      if (list.current?.contains(document.activeElement)) refocus.current = true;
      setExpanded(null);
    },
  });
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    if (activeId !== null && list.current && focusLost(list.current)) rows.current.get(activeId)?.focus({ preventScroll: true });
  });
  const rowProps = (key: ItemKey) => {
    const props = getItemProps(key);
    return {
      ...props,
      ref: (row: HTMLElement | null) => {
        props.ref(row);
        if (row) {
          rows.current.set(key, row);
          return;
        }
        if (rows.current.get(key)?.contains(document.activeElement)) refocus.current = true;
        rows.current.delete(key);
      },
    };
  };
  const toggle = (key: ItemKey) => {
    setActiveId(key);
    expand(key === expanded ? null : key);
  };

  return (
    <section ref={list} aria-label="Inbox items" className="@container flex flex-col gap-5">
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
                    <InboxRow key={item.key} item={item} now={now} at={at} expanded={item.key === expanded} keepPanel={opened.includes(item.key)} onToggle={() => toggle(item.key)} onOpen={() => titles.current.get(item.key)?.click()} titleRef={(link) => (link ? titles.current.set(item.key, link) : titles.current.delete(item.key))} itemProps={rowProps(item.key)} />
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
