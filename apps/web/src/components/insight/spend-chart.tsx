"use client";

import { computeUsd } from "@factory/core";
import { MotionConfig, motion } from "motion/react";
import { useLayoutEffect, useRef, useState } from "react";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { formatUsd } from "@/live/format";
import { cn } from "@/lib/utils";

export interface SpendDay {
  day: number;
  modelUsd: number | null;
  computeSeconds: number;
  turns: number;
}

type Metric = "model" | "compute" | "turns";

const METRICS: Record<Metric, { label: string; valueOf: (d: SpendDay, usdPerHour: number) => number; format: (n: number) => string }> = {
  model: { label: "Model spend", valueOf: (d) => d.modelUsd ?? 0, format: (n) => formatUsd(n) },
  compute: { label: "Compute estimate", valueOf: (d, rate) => computeUsd(d.computeSeconds, rate), format: (n) => (n === 0 ? "$0.00" : n < 0.01 ? "<$0.01" : `~${formatUsd(n)}`) },
  turns: { label: "Turns", valueOf: (d) => d.turns, format: (n) => String(n) },
};

const SPRING = { type: "spring", duration: 0.3, bounce: 0 } as const;
const HEIGHT = 168;
const PAD = { l: 44, r: 4, t: 14, b: 20 };

const dayLabel = (day: number) => new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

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

/** A monochrome bar per UTC day. The hidden table carries the same numbers for screen readers. */
export function SpendChart({ days, usdPerHour }: { days: readonly SpendDay[]; usdPerHour: number }) {
  const [metric, setMetric] = useState<Metric>(() => (Object.keys(METRICS) as Metric[]).find((m) => days.some((d) => METRICS[m].valueOf(d, usdPerHour) > 0)) ?? "model");
  const [hover, setHover] = useState<number | null>(null);
  const [ref, width] = useWidth();
  const { label, valueOf, format } = METRICS[metric];
  const values = days.map((d) => valueOf(d, usdPerHour));
  const max = Math.max(...values, 0);
  const top = max > 0 ? max : 1;
  const plotW = Math.max(0, width - PAD.l - PAD.r);
  const base = HEIGHT - PAD.b;
  const slot = days.length > 0 ? plotW / days.length : 0;
  const barW = Math.max(1, Math.min(18, slot * 0.6));
  const y = (v: number) => PAD.t + (1 - v / top) * (base - PAD.t);
  const total = values.reduce((sum, v) => sum + v, 0);
  const unpriced = metric === "model" && days.every((d) => d.modelUsd === null);
  const focused = hover === null ? null : days[hover];
  const ticks = days.length <= 1 ? [0] : [0, Math.floor((days.length - 1) / 2), days.length - 1];

  return (
    <section aria-label="Spend by day" className="flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col">
          <h2 className="font-medium text-sm">{label} by day</h2>
          <p className="text-muted-foreground text-xs tabular-nums">
            {focused ? `${dayLabel(focused.day)}: ${format(values[hover ?? 0] ?? 0)}` : `${unpriced ? "No price" : format(total)} over ${days.length} ${days.length === 1 ? "day" : "days"}, UTC`}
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
      <div ref={ref} className="relative w-full" style={{ height: HEIGHT }} aria-hidden>
        {width > 0 ? (
          <MotionConfig reducedMotion="user">
            <svg width={width} height={HEIGHT} className="absolute inset-0 overflow-visible" onMouseLeave={() => setHover(null)}>
              {[0, 0.5, 1].map((t) => (
                <g key={t}>
                  <line className={t === 0 ? "stroke-border" : "stroke-border/56"} x1={PAD.l} x2={width - PAD.r} y1={y(top * t)} y2={y(top * t)} />
                  <text className="fill-muted-foreground text-[10px] tabular-nums" dominantBaseline="middle" textAnchor="end" x={PAD.l - 6} y={y(top * t)}>
                    {max > 0 ? format(top * t) : t === 0 ? format(0) : ""}
                  </text>
                </g>
              ))}
              {days.map((d, i) => {
                const cx = PAD.l + slot * i + slot / 2;
                const v = values[i] ?? 0;
                const h = v > 0 ? Math.max(2, base - y(v)) : 0;
                return (
                  <g key={d.day} onMouseEnter={() => setHover(i)}>
                    <rect x={PAD.l + slot * i} y={PAD.t} width={slot} height={base - PAD.t} className="fill-transparent" />
                    <motion.rect
                      x={cx - barW / 2}
                      width={barW}
                      rx={Math.min(2, barW / 2)}
                      initial={false}
                      animate={{ y: base - h, height: h }}
                      transition={SPRING}
                      className={cn("transition-colors duration-150", hover === i ? "fill-foreground" : "fill-foreground/24")}
                    />
                  </g>
                );
              })}
              {ticks.map((i) => {
                const d = days[i];
                if (!d) return null;
                const cx = PAD.l + slot * i + slot / 2;
                const anchor = ticks.length > 1 && i === 0 ? "start" : ticks.length > 1 && i === days.length - 1 ? "end" : "middle";
                return (
                  <text key={d.day} className={cn("text-[10px] tabular-nums", hover === i ? "fill-foreground" : "fill-muted-foreground")} textAnchor={anchor} x={anchor === "start" ? cx - slot / 2 : anchor === "end" ? cx + slot / 2 : cx} y={HEIGHT - 4}>
                    {dayLabel(d.day)}
                  </text>
                );
              })}
            </svg>
          </MotionConfig>
        ) : null}
      </div>
      <table className="sr-only">
        <caption>Spend by UTC day</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">Model spend</th>
            <th scope="col">Compute estimate</th>
            <th scope="col">Turns</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.day}>
              <th scope="row">{dayLabel(d.day)}</th>
              <td>{d.modelUsd === null ? "no price" : formatUsd(d.modelUsd)}</td>
              <td>{METRICS.compute.format(computeUsd(d.computeSeconds, usdPerHour))}</td>
              <td>{d.turns}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
