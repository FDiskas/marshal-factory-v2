"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import type { Draft } from "./message";

export const COMMENT_MAX = 2_000;

const StoredDrafts = z.array(
  z.object({
    id: z.string().min(1),
    anchor: z.object({ path: z.string().min(1), side: z.enum(["old", "new"]), line: z.number().int().positive() }),
    code: z.string(),
    body: z.string().max(COMMENT_MAX),
  }),
);

function read<T>(key: string, schema: z.ZodType<T>, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown, empty: boolean) {
  try {
    if (empty) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // A full or blocked storage keeps the review in memory only.
  }
}

/** Drafts survive a reload. They are kept per job and per diff base, so a new attempt's diff starts with none. */
export const draftsKey = (job: string, base: string) => `factory.review.${job}.${base}`;

/** Read once on mount: the caller remounts its review when the job or the base changes. */
export function useDrafts(job: string, base: string): [Draft[], (next: (drafts: Draft[]) => Draft[]) => void] {
  const key = draftsKey(job, base);
  const [drafts, setDrafts] = useState<Draft[]>(() => read(key, StoredDrafts, []));
  useEffect(() => write(key, drafts, drafts.length === 0), [key, drafts]);
  return [drafts, setDrafts];
}

const LAYOUT_KEY = "factory.diff.layout";
const Layout = z.enum(["split", "unified"]);
export type Layout = z.infer<typeof Layout>;

export function useLayout(): [Layout, (layout: Layout) => void] {
  const [layout, setLayout] = useState<Layout>(() => read(LAYOUT_KEY, Layout, "unified"));
  return [
    layout,
    (next) => {
      setLayout(next);
      write(LAYOUT_KEY, next, false);
    },
  ];
}
