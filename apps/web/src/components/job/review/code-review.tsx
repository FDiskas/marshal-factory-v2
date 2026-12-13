"use client";

import type { DiffView } from "@factory/driver/lens";
import { MotionConfig, motion } from "motion/react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { KbdHint } from "@/components/kit/kbd-hint";
import { isTyping } from "@/components/kit/use-list-keys";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { cn } from "@/lib/utils";
import { Untrusted } from "../lens-view";
import { type Composer, FileReview, type NumberedHunk } from "./diff-file";
import { FileTree } from "./file-tree";
import { type Anchor, anchorKey, buildTree, lineCodes, numberLines, partners } from "./lines";
import { type Draft, unsent } from "./message";
import type { ReviewOffer } from "./offer";
import { ReviewPanel } from "./review-panel";
import { useDrafts, useLayout } from "./stored";

const LAYOUTS = [
  { id: "split", label: "Split" },
  { id: "unified", label: "Unified" },
] as const;

const toggled = (set: ReadonlySet<string>, path: string, on: boolean) => {
  const next = new Set(set);
  if (on) next.add(path);
  else next.delete(path);
  return next;
};

const SPLIT_MIN_PX = 640;
/** A jump ends once the window has not scrolled for this long. Until then scrolling never picks the active file, so the jump's own smooth scroll cannot override the file it chose. */
export const JUMP_QUIET_MS = 200;
/** A section whose top is at most this far below the viewport top is the one being read. */
const ACTIVE_TOP_PX = 96;

/** Split needs room for two columns of code, so a narrow container shows unified whatever the choice. */
function useWide(min: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWide((entry?.contentRect.width ?? min) >= min));
    observer.observe(element);
    return () => observer.disconnect();
  }, [min]);
  return [ref, wide] as const;
}

const UNTYPED_INPUTS = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "color", "range", "image"]);

/** The Viewed box is an input, but a key pressed on it is meant for the page. */
const typingInto = (target: EventTarget | null) => (target instanceof HTMLInputElement ? !UNTYPED_INPUTS.has(target.type) : isTyping(target));

/** A keypress meant for the page: not typed into a field, not inside a dialog or popover, and with no modifier. */
function pageKey(event: KeyboardEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || typingInto(event.target)) return false;
  return !(event.target instanceof Element && event.target.closest('[role="dialog"],[role="alertdialog"],[role="menu"],[data-slot="popover-popup"]'));
}

function anchorAt(element: Element | null): Anchor | null {
  if (!(element instanceof HTMLElement) || element.dataset.anchorPath === undefined) return null;
  const { anchorPath: path, anchorSide: side, anchorLine: line } = element.dataset;
  return side === "old" || side === "new" ? { path, side, line: Number(line) } : null;
}

interface CodeReviewProps {
  job: string;
  diff: DiffView;
  offer: ReviewOffer;
  /** Read time and Refresh, at the end of the toolbar. */
  tools: ReactNode;
  className?: string;
}

/** The Diff tab as a review: a file tree, files to mark viewed, line comments kept as drafts, and one Review popover that sends them. */
export function CodeReview({ job, diff, offer, tools, className }: CodeReviewProps) {
  const files = diff.files;
  const paths = useMemo(() => files.map((f) => f.path), [files]);
  const hunks = useMemo(
    () =>
      new Map(
        files.map((file) => [
          file.path,
          file.hunks.map((hunk): NumberedHunk => {
            const lines = numberLines(hunk);
            return { header: hunk.header, lines, partners: partners(lines) };
          }),
        ]),
      ),
    [files],
  );
  const tree = useMemo(() => buildTree(files), [files]);
  const lineCode = useMemo(() => lineCodes(hunks), [hunks]);
  const { drafts, setDrafts, saved } = useDrafts(job, diff.base);
  const gone = useMemo(() => new Set(drafts.filter((d) => !lineCode.has(anchorKey(d.anchor))).map((d) => d.id)), [drafts, lineCode]);
  const [layout, setLayout] = useLayout();
  const [viewed, setViewed] = useState<ReadonlySet<string>>(new Set());
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [active, setActive] = useState<string | null>(paths[0] ?? null);
  const [composer, setComposer] = useState<Composer | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const sections = useRef(new Map<string, HTMLElement>());
  const [rootRef, wide] = useWide(SPLIT_MIN_PX);

  const comments = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of drafts) counts.set(d.anchor.path, (counts.get(d.anchor.path) ?? 0) + 1);
    return counts;
  }, [drafts]);

  const startJump = useRef((_path: string) => {});
  const goTo = (path: string) => {
    startJump.current(path);
    setActive(path);
    sections.current.get(path)?.scrollIntoView?.({ block: "start", behavior: "smooth" });
  };

  const toggleViewed = (path: string) => {
    const on = !viewed.has(path);
    setViewed(toggled(viewed, path, on));
    setCollapsed((c) => toggled(c, path, on));
  };

  const openComposer = (next: Composer | null) => {
    if (next) setCollapsed((c) => toggled(c, next.anchor.path, false));
    setComposer(next);
    setSent(false);
  };

  const save = (at: Composer, body: string) => {
    setDrafts((all) => (at.editing ? all.map((d) => (d.id === at.editing ? { ...d, body } : d)) : [...all, { id: crypto.randomUUID(), anchor: at.anchor, code: at.code, body }]));
    setComposer(null);
  };

  const latest = useRef({ active, paths, toggleViewed, goTo, openComposer, layout, setLayout, wide, lineCode });
  useEffect(() => {
    latest.current = { active, paths, toggleViewed, goTo, openComposer, layout, setLayout, wide, lineCode };
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!pageKey(event)) return;
      const now = latest.current;
      const key = event.key.toLowerCase();
      if (event.repeat && key !== "j" && key !== "k") return;
      const at = now.active === null ? -1 : now.paths.indexOf(now.active);
      switch (key) {
        case "j":
        case "k": {
          const next = now.paths[Math.min(Math.max(at + (key === "j" ? 1 : -1), 0), now.paths.length - 1)];
          if (next === undefined) return;
          event.preventDefault();
          now.goTo(next);
          return;
        }
        case "v":
          if (now.active === null) return;
          event.preventDefault();
          now.toggleViewed(now.active);
          return;
        case "s":
          if (!now.wide) return;
          event.preventDefault();
          now.setLayout(now.layout === "split" ? "unified" : "split");
          return;
        case "c": {
          const anchor = anchorAt(document.activeElement);
          const code = anchor ? now.lineCode.get(anchorKey(anchor)) : undefined;
          if (!anchor || code === undefined) return;
          event.preventDefault();
          now.openComposer({ anchor, code, editing: null });
          return;
        }
        case "r":
          event.preventDefault();
          setReviewOpen(true);
          return;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    let frame = 0;
    let jumpEnd: ReturnType<typeof setTimeout> | undefined;
    let jumping = false;
    let jumpedTo: string | null = null;
    // When the hold ends, the jumped-to file keeps the highlight while it is still on screen (a short last file never
    // reaches the top); if the reader scrolled it away during the hold, the file under the top line takes over.
    const endJump = () => {
      jumping = false;
      const rect = jumpedTo === null ? undefined : sections.current.get(jumpedTo)?.getBoundingClientRect();
      if (!rect || rect.bottom <= ACTIVE_TOP_PX || rect.top >= window.innerHeight) pick();
    };
    const holdJump = () => {
      clearTimeout(jumpEnd);
      jumpEnd = setTimeout(endJump, JUMP_QUIET_MS);
    };
    const pick = () => {
      let current: string | null = null;
      for (const path of latest.current.paths) {
        const top = sections.current.get(path)?.getBoundingClientRect().top;
        if (top !== undefined && top <= ACTIVE_TOP_PX) current = path;
      }
      if (current !== null) setActive(current);
    };
    const onScroll = () => {
      if (jumping) return holdJump();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(pick);
    };
    startJump.current = (path) => {
      jumping = true;
      jumpedTo = path;
      cancelAnimationFrame(frame);
      holdJump();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      startJump.current = () => {};
      cancelAnimationFrame(frame);
      clearTimeout(jumpEnd);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  const jump = (draft: Draft) => {
    setReviewOpen(false);
    setCollapsed((c) => toggled(c, draft.anchor.path, false));
    goTo(draft.anchor.path);
  };

  const additions = files.reduce((n, f) => n + f.additions, 0);
  const deletions = files.reduce((n, f) => n + f.deletions, 0);
  const total = files.length + diff.omitted;
  const seen = paths.filter((p) => viewed.has(p)).length;

  return (
    <MotionConfig reducedMotion="user">
      <div ref={rootRef} className={cn("@container flex flex-col gap-3", className)}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
          <span className="font-medium text-foreground tabular-nums">
            {total} {total === 1 ? "file" : "files"}
          </span>
          <span className="font-mono tabular-nums">
            <span className="text-success-foreground">+{additions}</span> <span className="text-destructive-foreground">−{deletions}</span>
          </span>
          <span className="text-muted-foreground">
            against <span className="font-mono">{diff.base.slice(0, 7)}</span>
          </span>
          <span className="flex items-center gap-2 text-muted-foreground" aria-live="polite">
            <span className="tabular-nums">
              {seen} of {files.length} viewed
            </span>
            <span className="h-1 w-16 overflow-hidden rounded-full bg-muted" aria-hidden>
              <motion.span className="block h-full origin-left rounded-full bg-success" initial={false} animate={{ scaleX: files.length === 0 ? 0 : seen / files.length }} transition={{ type: "spring", duration: 0.3, bounce: 0 }} />
            </span>
          </span>
          {sent ? (
            <span className="text-success-foreground" role="status">
              Sent to the agent
            </span>
          ) : null}
          {saved ? null : (
            <span className="text-warning-foreground" role="status">
              This browser will not store drafts. They last until you leave the page.
            </span>
          )}
          <span className="ms-auto flex items-center gap-2">
            {tools}
            {wide ? (
            <SegmentedControl size="sm" aria-label="Diff layout">
              {LAYOUTS.map(({ id, label }) => (
                <SegmentedControlItem key={id} aria-pressed={layout === id} data-pressed={layout === id ? "" : undefined} onClick={() => setLayout(id)} className="text-xs sm:text-xs">
                  {label}
                </SegmentedControlItem>
              ))}
            </SegmentedControl>
            ) : null}
            <ReviewPanel
              job={job}
              drafts={drafts}
              gone={gone}
              offer={offer}
              open={reviewOpen}
              onOpen={setReviewOpen}
              onJump={jump}
              onDelete={(id) => setDrafts((all) => all.filter((d) => d.id !== id))}
              onSent={(sent) => {
                setDrafts((all) => unsent(all, sent));
                setReviewOpen(false);
                setSent(true);
              }}
            />
          </span>
        </div>
        <Untrusted>
          <div className="flex flex-col gap-3 @4xl:flex-row @4xl:items-start">
            <div className="max-h-56 overflow-y-auto rounded-lg border p-1 @4xl:max-h-none @4xl:w-56 @4xl:shrink-0">
              <FileTree tree={tree} active={active} viewed={viewed} comments={comments} onSelect={goTo} />
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              {files.map((file) => (
                <FileReview
                  key={file.path}
                  file={file}
                  hunks={hunks.get(file.path) ?? []}
                  layout={wide ? layout : "unified"}
                  viewed={viewed.has(file.path)}
                  collapsed={collapsed.has(file.path)}
                  active={active === file.path}
                  drafts={drafts.filter((d) => d.anchor.path === file.path)}
                  composer={composer?.anchor.path === file.path ? composer : null}
                  sectionRef={(element) => {
                    if (element) sections.current.set(file.path, element);
                    else sections.current.delete(file.path);
                  }}
                  onViewed={() => toggleViewed(file.path)}
                  onCollapsed={() => setCollapsed((c) => toggled(c, file.path, !c.has(file.path)))}
                  onComposer={openComposer}
                  onSave={save}
                  onDelete={(id) => setDrafts((all) => all.filter((d) => d.id !== id))}
                />
              ))}
              {diff.omitted > 0 || diff.truncated ? (
                <p className="text-xs text-muted-foreground">
                  {diff.omitted > 0 ? `${diff.omitted} more ${diff.omitted === 1 ? "file is" : "files are"} not shown. ` : ""}
                  {diff.truncated ? "The diff was cut at its size limit." : ""}
                </p>
              ) : null}
            </div>
          </div>
        </Untrusted>
        <div className="hidden flex-wrap items-center gap-x-4 gap-y-1 @lg:flex">
          <KbdHint keys={["J", "K"]} label="files" />
          <KbdHint keys={["V"]} label="viewed" />
          {wide ? <KbdHint keys={["S"]} label="split" /> : null}
          <KbdHint keys={["C"]} label="comment on the focused line" />
          <KbdHint keys={["R"]} label="review" />
        </div>
      </div>
    </MotionConfig>
  );
}
