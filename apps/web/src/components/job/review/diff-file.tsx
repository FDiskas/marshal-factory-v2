"use client";

import type { DiffFile } from "@factory/driver/lens";
import { CheckIcon, ChevronRightIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, type ReactNode, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { cn } from "@/lib/utils";
import { type Anchor, anchorOf, changedRange, type Line, type LineKind, sameAnchor, splitRows } from "./lines";
import { anchorLabel, type Draft } from "./message";
import { COMMENT_MAX, type Layout } from "./stored";

export const EASE = [0.23, 1, 0.32, 1] as const;

export const NOTICE: Record<DiffFile["notices"][number]["reason"], string> = {
  type_changed: "Type changed",
  not_a_file: "Not a file",
  unreadable: "Unreadable",
  cut: "Cut",
};

/** The line a comment is being written on, and the draft it replaces when it edits one. */
export interface Composer {
  anchor: Anchor;
  code: string;
  editing: string | null;
}

export interface NumberedHunk {
  header: string;
  lines: Line[];
  partners: Map<Line, Line>;
}

const ROW: Record<LineKind, string> = { add: "bg-success/8", del: "bg-destructive/8", ctx: "" };
const GUTTER: Record<LineKind, string> = {
  add: "bg-success/14 text-success-foreground/80 shadow-[inset_2px_0_0_var(--color-success)]",
  del: "bg-destructive/14 text-destructive-foreground/80 shadow-[inset_2px_0_0_var(--color-destructive)]",
  ctx: "text-muted-foreground/60",
};
const SIGN: Record<LineKind, string> = { add: "+", del: "−", ctx: "" };
const WORD_MARK: Record<LineKind, string> = { add: "bg-success/24", del: "bg-destructive/22", ctx: "" };

function CodeText({ line, partner }: { line: Line; partner: Line | undefined }) {
  if (!partner || line.kind === "ctx") return <>{line.text}</>;
  const range = line.kind === "del" ? changedRange(line.text, partner.text) : changedRange(partner.text, line.text);
  const end = line.kind === "del" ? range.endA : range.endB;
  if (end <= range.start || (range.start === 0 && end === line.text.length)) return <>{line.text}</>;
  return (
    <>
      {line.text.slice(0, range.start)}
      <mark className={cn("rounded-[3px] text-inherit", WORD_MARK[line.kind])}>{line.text.slice(range.start, end)}</mark>
      {line.text.slice(end)}
    </>
  );
}

const lineLabel = (anchor: Anchor) => `Comment on ${anchor.side === "old" ? "removed line" : "line"} ${anchor.line}`;

/** The line number cells, as one button that opens a comment on the line. */
function Gutter({ path, line, numbers, onComment }: { path: string; line: Line; numbers: (number | null)[]; onComment: (composer: Composer) => void }) {
  const anchor = anchorOf(path, line);
  const cells = numbers.map((n, i) => (
    <span key={i} className="w-10 shrink-0 px-1.5 text-right tabular-nums">
      {n ?? ""}
    </span>
  ));
  if (!anchor) return <span className={cn("flex shrink-0 select-none", GUTTER[line.kind])}>{cells}</span>;
  return (
    <button
      type="button"
      aria-label={lineLabel(anchor)}
      data-anchor-path={anchor.path}
      data-anchor-side={anchor.side}
      data-anchor-line={anchor.line}
      data-anchor-code={line.text}
      onClick={() => onComment({ anchor, code: line.text, editing: null })}
      className={cn(
        "flex shrink-0 cursor-pointer select-none outline-none hover:bg-primary/10 hover:text-primary focus-visible:bg-primary/10 focus-visible:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
        GUTTER[line.kind],
      )}
    >
      {cells}
    </button>
  );
}

function LineBody({ line, partner }: { line: Line; partner: Line | undefined }) {
  return (
    <>
      <span className={cn("w-4 shrink-0 text-center select-none", line.kind === "add" ? "text-success-foreground" : line.kind === "del" ? "text-destructive-foreground" : "")}>{SIGN[line.kind]}</span>
      <span className="min-w-0 flex-1 pe-3 whitespace-pre-wrap [overflow-wrap:anywhere]">
        <CodeText line={line} partner={partner} />
      </span>
    </>
  );
}

function DraftCard({ draft, onEdit, onDelete }: { draft: Draft; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="mx-3 my-1.5 flex max-w-2xl items-start gap-2 rounded-lg border bg-card px-3 py-2 font-sans text-[13px]" data-draft={draft.id}>
      <Badge variant="outline" className="mt-px shrink-0">
        Draft
      </Badge>
      <p className="min-w-0 flex-1 break-words whitespace-pre-wrap">{draft.body}</p>
      <Button type="button" size="icon-xs" variant="ghost" aria-label={`Edit comment on ${anchorLabel(draft.anchor)}`} onClick={onEdit}>
        <PencilIcon />
      </Button>
      <Button type="button" size="icon-xs" variant="ghost" aria-label={`Delete comment on ${anchorLabel(draft.anchor)}`} onClick={onDelete}>
        <Trash2Icon />
      </Button>
    </div>
  );
}

function CommentBox({ initial, onCancel, onSave }: { initial: string; onCancel: () => void; onSave: (body: string) => void }) {
  const [body, setBody] = useState(initial);
  const save = () => {
    if (body.trim()) onSave(body.trim());
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: EASE }}
      className="mx-3 my-2 flex max-w-2xl flex-col gap-2 rounded-lg border bg-card p-2 font-sans"
    >
      <textarea
        aria-label="Comment"
        autoFocus
        rows={3}
        maxLength={COMMENT_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          if (e.key === "Escape") {
            e.stopPropagation();
            onCancel();
          }
        }}
        placeholder="What should the agent change here?"
        className="min-h-16 w-full resize-y rounded-md border bg-background px-2.5 py-2 text-[13px] outline-none placeholder:text-muted-foreground/72 focus-visible:border-ring/60 focus-visible:ring-3 focus-visible:ring-ring/16 dark:bg-input/32"
      />
      <div className="flex items-center justify-end gap-1.5">
        <span className="me-auto ps-1 text-[11px] text-muted-foreground">
          <Kbd className="h-4 text-[10px]">⌘↵</Kbd> to save. Drafts stay in this browser until you send the review.
        </span>
        <Button type="button" size="xs" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" size="xs" disabled={!body.trim()} onClick={save}>
          {initial ? "Save" : "Add comment"}
        </Button>
      </div>
    </motion.div>
  );
}

export interface FileReviewProps {
  file: DiffFile;
  hunks: NumberedHunk[];
  layout: Layout;
  viewed: boolean;
  collapsed: boolean;
  active: boolean;
  drafts: Draft[];
  composer: Composer | null;
  sectionRef: (element: HTMLElement | null) => void;
  onViewed: () => void;
  onCollapsed: () => void;
  onComposer: (composer: Composer | null) => void;
  onSave: (composer: Composer, body: string) => void;
  onDelete: (id: string) => void;
}

/** One changed file: its header with the Viewed box, then its hunks with numbered lines, word marks and the drafts on them. */
export function FileReview(props: FileReviewProps) {
  const { file, hunks, layout, viewed, collapsed, active, drafts, composer, sectionRef, onViewed, onCollapsed, onComposer, onSave, onDelete } = props;
  const slash = file.path.lastIndexOf("/");
  const silent = file.hunks.length === 0 && file.notices.length === 0;

  const extras = (anchor: Anchor | null): ReactNode => {
    if (!anchor) return null;
    const here = drafts.filter((d) => sameAnchor(d.anchor, anchor));
    const open = composer !== null && sameAnchor(composer.anchor, anchor) ? composer : null;
    if (here.length === 0 && !open) return null;
    return (
      <div className="border-y bg-muted/40 py-0.5">
        {here.map((draft) =>
          open?.editing === draft.id ? null : (
            <DraftCard key={draft.id} draft={draft} onEdit={() => onComposer({ anchor: draft.anchor, code: draft.code, editing: draft.id })} onDelete={() => onDelete(draft.id)} />
          ),
        )}
        {open ? <CommentBox key={open.editing ?? "new"} initial={here.find((d) => d.id === open.editing)?.body ?? ""} onCancel={() => onComposer(null)} onSave={(body) => onSave(open, body)} /> : null}
      </div>
    );
  };

  return (
    <section ref={sectionRef} aria-label={file.path} data-active={active || undefined} className={cn("scroll-mt-14 overflow-clip rounded-lg border bg-card", active && "border-ring/40")}>
      <div className={cn("flex h-10 items-center gap-2 ps-1.5 pe-2.5", !collapsed && "border-b")}>
        <Button type="button" size="icon-xs" variant="ghost" aria-expanded={!collapsed} aria-label={collapsed ? `Expand ${file.path}` : `Collapse ${file.path}`} onClick={onCollapsed}>
          <ChevronRightIcon className={cn("transition-transform duration-200 ease-out", !collapsed && "rotate-90")} />
        </Button>
        <span className="min-w-0 flex-1 truncate font-mono text-xs">
          {slash >= 0 ? <span className="text-muted-foreground">{file.path.slice(0, slash + 1)}</span> : null}
          <span className="font-medium">{file.path.slice(slash + 1)}</span>
        </span>
        {file.status === "added" ? <Badge variant="success">New</Badge> : file.status === "deleted" ? <Badge variant="error">Deleted</Badge> : null}
        {file.binary ? <Badge variant="outline">binary</Badge> : null}
        {[...new Set(file.notices.map((n) => n.reason))].map((reason) => (
          <Badge key={reason} variant="outline">
            {NOTICE[reason].toLowerCase()}
          </Badge>
        ))}
        <span className="hidden shrink-0 font-mono text-xs tabular-nums @md:inline">
          <span className="text-success-foreground">+{file.additions}</span>
          {file.deletions > 0 ? <span className="ms-1 text-destructive-foreground">−{file.deletions}</span> : null}
        </span>
        <label className="flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border px-2 text-xs text-muted-foreground transition-colors focus-within:ring-2 focus-within:ring-ring hover:text-foreground has-checked:border-success/32 has-checked:bg-success/8 has-checked:text-success-foreground">
          <input type="checkbox" className="peer sr-only" checked={viewed} onChange={onViewed} />
          <span aria-hidden className="flex size-3.5 items-center justify-center rounded-[4px] border border-muted-foreground/50 transition-colors peer-checked:border-success peer-checked:bg-success peer-checked:text-white">
            {viewed ? <CheckIcon className="size-2.5" strokeWidth={3} /> : null}
          </span>
          Viewed
        </label>
      </div>
      <AnimatePresence initial={false}>
        {collapsed ? null : (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22, ease: EASE }} className="overflow-hidden">
            <div className="font-mono text-xs leading-5">
              {file.notices.map((notice, i) => (
                <p key={i} className="border-b px-3 py-2 font-sans text-muted-foreground last:border-b-0">
                  <span className="font-medium text-foreground">{NOTICE[notice.reason]}:</span> {notice.detail}
                </p>
              ))}
              {hunks.map((hunk, hi) => (
                <Fragment key={hi}>
                  <div className="truncate bg-muted/60 px-3 py-1 text-muted-foreground">{hunk.header}</div>
                  {layout === "split"
                    ? splitRows(hunk.lines).map(({ left, right }, ri) => (
                        <Fragment key={ri}>
                          <div className="grid grid-cols-2">
                            <div className={cn("flex min-w-0 border-e", left ? ROW[left.kind] : "bg-muted/40")}>
                              {left ? (
                                <>
                                  {left.kind === "del" ? (
                                    <Gutter path={file.path} line={left} numbers={[left.old]} onComment={onComposer} />
                                  ) : (
                                    <span className={cn("w-10 shrink-0 px-1.5 text-right tabular-nums select-none", GUTTER.ctx)}>{left.old}</span>
                                  )}
                                  <LineBody line={left} partner={hunk.partners.get(left)} />
                                </>
                              ) : null}
                            </div>
                            <div className={cn("flex min-w-0", right ? ROW[right.kind] : "bg-muted/40")}>
                              {right ? (
                                <>
                                  <Gutter path={file.path} line={right} numbers={[right.new]} onComment={onComposer} />
                                  <LineBody line={right} partner={hunk.partners.get(right)} />
                                </>
                              ) : null}
                            </div>
                          </div>
                          {left?.kind === "del" ? extras(anchorOf(file.path, left)) : null}
                          {right ? extras(anchorOf(file.path, right)) : null}
                        </Fragment>
                      ))
                    : hunk.lines.map((line, li) => (
                        <Fragment key={li}>
                          <div className={cn("flex", ROW[line.kind])}>
                            <Gutter path={file.path} line={line} numbers={[line.old, line.new]} onComment={onComposer} />
                            <LineBody line={line} partner={hunk.partners.get(line)} />
                          </div>
                          {extras(anchorOf(file.path, line))}
                        </Fragment>
                      ))}
                </Fragment>
              ))}
              {silent ? <p className="px-3 py-2 font-sans text-muted-foreground">{file.binary ? "Binary file, not shown." : "No text changes to show."}</p> : null}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
