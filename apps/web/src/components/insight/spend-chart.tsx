"use client";

import { computeUsd, SPEND_SERIES_MAX, type SpendBucket } from "@factory/core";
import { MotionConfig, motion } from "motion/react";
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from "react";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { formatUsd } from "@/live/format";
import { cn } from "@/lib/utils";

export interface SpendPoint {
  start: number;
  modelUsd: number | null;
  computeSeconds: number;
  turns: number;
}

export interface SpendChartSeries {
  bucket: SpendBucket;
  points: readonly SpendPoint[];
  firstPartial: boolean;
  clipped: boolean;
}

type Metric = "model" | "compute" | "turns";

const METRICS: Record<Metric, { label: string; zero: string; valueOf: (p: SpendPoint, usdPerHour: number) => number; format: (n: number) => string; readout: (p: SpendPoint, usdPerHour: number) => string }> = {
  model: { label: "Model spend", zero: "$0", valueOf: (p) => p.modelUsd ?? 0, format: (n) => formatUsd(n), readout: (p) => (p.modelUsd === null ? "no price" : formatUsd(p.modelUsd)) },
  compute: { label: "Compute estimate", zero: "$0", valueOf: (p, rate) => computeUsd(p.computeSeconds, rate), format: formatCompute, readout: (p, rate) => formatCompute(computeUsd(p.computeSeconds, rate)) },
  turns: { label: "Turns", zero: "0", valueOf: (p) => p.turns, format: (n) => String(n), readout: (p) => String(p.turns) },
};

function formatCompute(n: number) {
  return n === 0 ? "$0.00" : n < 0.01 ? "<$0.01" : `~${formatUsd(n)}`;
}

const BUCKET_TEXT: Record<SpendBucket, { one: string; many: string; column: string; label: (start: number) => string }> = {
  day: { one: "day", many: "days", column: "Day", label: (start) => new Date(start).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) },
  week: { one: "week", many: "weeks", column: "Week", label: (start) => `Week of ${new Date(start).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}` },
  month: { one: "month", many: "months", column: "Month", label: (start) => new Date(start).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) },
};

const tickLabel = (bucket: SpendBucket, start: number) => (bucket === "week" ? BUCKET_TEXT.day.label(start) : BUCKET_TEXT[bucket].label(start));

/** The first, middle and last bucket, each once. */
export const tickIndexes = (count: number) => [...new Set([0, Math.floor((count - 1) / 2), Math.max(0, count - 1)])];

const SPRING = { type: "spring", duration: 0.3, bounce: 0 } as const;
const HEIGHT = 168;
const PAD = { l: 44, r: 4, t: 14, b: 20 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** A monochrome bar per UTC day, week or month. Bars take focus one at a time (arrow keys move it) and a tap or focus shows the same readout as a hover. The hidden table carries the same numbers for screen readers. */
export function SpendChart({ series, usdPerHour }: { series: SpendChartSeries; usdPerHour: number }) {
  const { bucket, points, firstPartial, clipped } = series;
  const [metric, setMetric] = useState<Metric>(() => (Object.keys(METRICS) as Metric[]).find((m) => points.some((p) => METRICS[m].valueOf(p, usdPerHour) > 0)) ?? "model");
  // Hover wins while the pointer is over a bar; otherwise the keyboard-focused or tapped bar keeps the readout.
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const active = hovered ?? selected;
  const [ref, width] = useWidth();
  const svgRef = useRef<SVGSVGElement>(null);
  const { label, zero, valueOf, format, readout } = METRICS[metric];
  const text = BUCKET_TEXT[bucket];
  const values = points.map((p) => valueOf(p, usdPerHour));
  const max = Math.max(...values, 0);
  const top = max > 0 ? max : 1;
  const plotW = Math.max(0, width - PAD.l - PAD.r);
  const base = HEIGHT - PAD.b;
  const slot = points.length > 0 ? plotW / points.length : 0;
  const barW = Math.max(1, Math.min(18, slot * 0.6));
  const y = (v: number) => PAD.t + (1 - v / top) * (base - PAD.t);
  const total = values.reduce((sum, v) => sum + v, 0);
  const unpriced = metric === "model" && points.every((p) => p.modelUsd === null);
  const focused = active === null ? null : points[active];
  const ticks = tickIndexes(points.length);
  const notes = [clipped && `newest ${SPEND_SERIES_MAX} months shown`, firstPartial && `first ${text.one} partial`].filter(Boolean);
  const tabStop = selected ?? points.length - 1;

  const moveFocus = (event: KeyboardEvent<SVGGElement>, i: number) => {
    const next = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: points.length - 1 }[event.key];
    if (next === undefined || next < 0 || next >= points.length) return;
    event.preventDefault();
    svgRef.current?.querySelectorAll<SVGGElement>("[data-bar]")[next]?.focus();
  };

  return (
    <section aria-label="Spend over time" className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="font-medium text-sm">{`${label} by ${text.one}`}</h2>
          <p className="text-muted-foreground text-xs tabular-nums">
            {focused ? `${text.label(focused.start)}: ${readout(focused, usdPerHour)}` : `${unpriced ? "No price" : format(total)} over ${points.length} ${points.length === 1 ? text.one : text.many}, UTC${notes.length > 0 ? ` (${notes.join(", ")})` : ""}`}
          </p>
        </div>
        <Tabs value={metric} onValueChange={(value) => setMetric(value as Metric)}>
          <TabsList aria-label="Chart metric">
            {(Object.keys(METRICS) as Metric[]).map((m) => (
              <TabsTab key={m} value={m} className="text-xs sm:text-xs">
                {METRICS[m].label}
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div ref={ref} className="relative w-full" style={{ height: HEIGHT }}>
        {width > 0 ? (
          <MotionConfig reducedMotion="user">
            <svg
              ref={svgRef}
              role="group"
              aria-label={`${label} by ${text.one}`}
              width={width}
              height={HEIGHT}
              className="absolute inset-0 overflow-visible"
              onMouseLeave={() => setHovered(null)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setSelected(null);
              }}
            >
              <g aria-hidden>
                {[0, 0.5, 1].map((t) => (
                  <g key={t}>
                    <line className={t === 0 ? "stroke-border" : "stroke-border/56"} x1={PAD.l} x2={width - PAD.r} y1={y(top * t)} y2={y(top * t)} />
                    <text className="fill-muted-foreground text-[10px] tabular-nums" dominantBaseline="middle" textAnchor="end" x={PAD.l - 6} y={y(top * t)}>
                      {t === 0 ? zero : max > 0 ? format(top * t) : ""}
                    </text>
                  </g>
                ))}
              </g>
              {points.map((p, i) => {
                const cx = PAD.l + slot * i + slot / 2;
                const v = values[i] ?? 0;
                const h = v > 0 ? Math.max(2, base - y(v)) : 0;
                return (
                  <g
                    key={p.start}
                    data-bar
                    role="img"
                    tabIndex={i === tabStop ? 0 : -1}
                    aria-label={`${text.label(p.start)}: ${readout(p, usdPerHour)}`}
                    className="group/bar cursor-default outline-none"
                    onMouseEnter={() => setHovered(i)}
                    onFocus={() => setSelected(i)}
                    onClick={() => setSelected(i)}
                    onKeyDown={(event) => moveFocus(event, i)}
                  >
                    <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={base - PAD.t} className="fill-transparent" />
                    <rect x={PAD.l + slot * i + 0.5} y={PAD.t - 4} width={Math.max(0, slot - 1)} height={base - PAD.t + 4} rx={3} className="fill-none stroke-ring stroke-2 opacity-0 group-focus-visible/bar:opacity-100" />
                    <motion.rect
                      x={cx - barW / 2}
                      width={barW}
                      rx={Math.min(2, barW / 2)}
                      initial={false}
                      animate={{ y: base - h, height: h }}
                      transition={SPRING}
                      className={cn("transition-colors duration-150", active === i ? "fill-foreground" : "fill-foreground/24")}
                    />
                  </g>
                );
              })}
              <g aria-hidden>
                {ticks.map((i) => {
                  const p = points[i];
                  if (!p) return null;
                  const cx = PAD.l + slot * i + slot / 2;
                  const anchor = ticks.length > 1 && i === 0 ? "start" : ticks.length > 1 && i === points.length - 1 ? "end" : "middle";
                  return (
                    <text key={p.start} className={cn("text-[10px] tabular-nums", active === i ? "fill-foreground" : "fill-muted-foreground")} textAnchor={anchor} x={anchor === "start" ? cx - slot / 2 : anchor === "end" ? cx + slot / 2 : cx} y={HEIGHT - 4}>
                      {tickLabel(bucket, p.start)}
                    </text>
                  );
                })}
              </g>
            </svg>
          </MotionConfig>
        ) : null}
      </div>
      <table className="sr-only">
        <caption>Spend by UTC {text.one}</caption>
        <thead>
          <tr>
            <th scope="col">{text.column}</th>
            <th scope="col">Model spend</th>
            <th scope="col">Compute estimate</th>
            <th scope="col">Turns</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p) => (
            <tr key={p.start}>
              <th scope="row">{text.label(p.start)}</th>
              <td>{METRICS.model.readout(p, usdPerHour)}</td>
              <td>{METRICS.compute.readout(p, usdPerHour)}</td>
              <td>{p.turns}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
