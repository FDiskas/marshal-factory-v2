"use client";

import type { HealthLevel, ResourcePart, ResourcesReading, SectionHealth } from "@factory/core";
import { AlertTriangleIcon, CheckCircle2Icon, XCircleIcon } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { type ReactNode, useState } from "react";
import { Tabs, TabsList, TabsTab } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { dockerDiskTotalBytes, formatCpuPercent, formatGigabytes } from "../../health-view";

type Metric = "memory" | "cpu" | "disk";

const PART_COLORS = [
  "var(--color-chart-1)",
  "var(--color-chart-2)",
  "var(--color-chart-3)",
  "var(--color-chart-4)",
  "var(--color-chart-5)",
] as const;

const DISK_SEGMENTS = [
  { id: "images", label: "Images", color: "var(--color-chart-1)" },
  { id: "volumes", label: "Volumes", color: "var(--color-chart-2)" },
  { id: "containers", label: "Containers", color: "var(--color-chart-3)" },
  { id: "cache", label: "Build cache", color: "var(--color-chart-4)" },
  { id: "other", label: "Other host", color: "color-mix(in srgb, var(--color-foreground) 18%, transparent)" },
] as const;

const LEVEL_ICON: Record<HealthLevel, { icon: typeof CheckCircle2Icon; className: string; label: string }> = {
  ok: { icon: CheckCircle2Icon, className: "text-success-foreground", label: "OK" },
  warn: { icon: AlertTriangleIcon, className: "text-warning-foreground", label: "Warning" },
  error: { icon: XCircleIcon, className: "text-destructive-foreground", label: "Problem" },
};

const METRIC_TABS: readonly { id: Metric; label: string }[] = [
  { id: "memory", label: "Memory" },
  { id: "cpu", label: "CPU" },
  { id: "disk", label: "Disk" },
];

interface BarSegment {
  id: string;
  label: string;
  value: number;
  detail: string;
  color: string;
}

const percentOf = (used: number, total: number) => (total > 0 ? Math.min(100, Math.round((used / total) * 100)) : 0);
const shareWidth = (value: number, total: number) => (total > 0 ? Math.min(100, (value / total) * 100) : 0);

function colorForPart(index: number): string {
  return PART_COLORS[index % PART_COLORS.length] ?? PART_COLORS[0];
}

function metricValueOf(part: ResourcePart, metric: Metric): number {
  if (metric === "memory") return part.memoryBytes;
  if (metric === "cpu") return part.cpuPercent;
  return part.diskBytes;
}

function StackedCapacityCard({
  title,
  primary,
  secondary,
  percent,
  segments,
  total,
  footer,
  hoveredId,
  onHover,
}: {
  title: string;
  primary: string;
  secondary: string;
  percent: number | null;
  segments: readonly BarSegment[];
  total: number;
  footer: ReactNode;
  hoveredId: string | null;
  onHover: (id: string | null) => void;
}) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : ({ type: "spring", duration: 0.45, bounce: 0 } as const);

  return (
    <div className="flex min-w-0 flex-col gap-2.5 rounded-lg border bg-muted/20 p-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium text-xs text-muted-foreground">{title}</span>
        {percent === null ? null : <span className="font-medium text-xs tabular-nums">{percent}%</span>}
      </div>
      <div className="flex items-baseline gap-1.5 tabular-nums">
        <span className="font-semibold text-lg leading-none tracking-tight">{primary}</span>
        <span className="truncate text-muted-foreground text-xs">{secondary}</span>
      </div>
      <div
        aria-label={`${title} usage bar`}
        className="flex h-2.5 w-full gap-px overflow-hidden rounded-full bg-muted"
        onPointerLeave={() => onHover(null)}
        role="img"
      >
        {segments
          .filter((segment) => segment.value > 0)
          .map((segment) => {
            const width = shareWidth(segment.value, total);
            const dimmed = hoveredId !== null && hoveredId !== segment.id;
            return (
              <motion.div
                animate={{ width: `${width}%`, opacity: dimmed ? 0.35 : 1 }}
                className="h-full min-w-[2px] first:rounded-l-full last:rounded-r-full"
                initial={false}
                key={segment.id}
                onPointerEnter={() => onHover(segment.id)}
                style={{ backgroundColor: segment.color }}
                title={`${segment.label}: ${segment.detail}`}
                transition={transition}
              />
            );
          })}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">{footer}</div>
    </div>
  );
}

export function ResourceGraph({
  reading,
  health,
  updated,
}: {
  reading: ResourcesReading | null;
  health: SectionHealth;
  updated: ReactNode | null;
}) {
  const [metric, setMetric] = useState<Metric>("memory");
  const [hoveredPartId, setHoveredPartId] = useState<string | null>(null);
  const [hoveredDiskId, setHoveredDiskId] = useState<string | null>(null);
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : ({ type: "spring", duration: 0.45, bounce: 0 } as const);

  const badge = LEVEL_ICON[health.level];
  const StatusIcon = badge.icon;

  if (!reading) {
    return (
      <section aria-label="System resources" className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <StatusIcon className={cn("size-4 shrink-0", badge.className)} />
            <div>
              <h2 className="font-medium text-sm leading-tight">System resources</h2>
              <p className="text-muted-foreground text-xs">Reconcile records memory, CPU and disk usage every 10 minutes.</p>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const { host, disk, parts } = reading;
  const colorByPartId = new Map(parts.map((part, index) => [part.id, colorForPart(index)]));
  const totalMemoryUsed = parts.reduce((sum, part) => sum + part.memoryBytes, 0);
  const totalCpuUsed = parts.reduce((sum, part) => sum + part.cpuPercent, 0);
  const serviceMemory = parts.filter((p) => p.kind === "service").reduce((sum, p) => sum + p.memoryBytes, 0);
  const sandboxMemory = parts.filter((p) => p.kind === "sandbox").reduce((sum, p) => sum + p.memoryBytes, 0);
  const serviceCpu = parts.filter((p) => p.kind === "service").reduce((sum, p) => sum + p.cpuPercent, 0);
  const sandboxCpu = parts.filter((p) => p.kind === "sandbox").reduce((sum, p) => sum + p.cpuPercent, 0);

  const memorySegments: BarSegment[] = parts.map((part) => ({
    id: part.id,
    label: part.name,
    value: part.memoryBytes,
    detail: formatGigabytes(part.memoryBytes),
    color: colorByPartId.get(part.id) ?? PART_COLORS[0],
  }));

  const cpuCapacity = host.cpus * 100;
  const cpuSegments: BarSegment[] = parts.map((part) => ({
    id: part.id,
    label: part.name,
    value: part.cpuPercent,
    detail: formatCpuPercent(part.cpuPercent),
    color: colorByPartId.get(part.id) ?? PART_COLORS[0],
  }));

  const dockerTotal = dockerDiskTotalBytes(disk);
  const hasHostDisk = disk.hostTotalBytes !== null && disk.hostUsedBytes !== null;
  const diskDenominator = hasHostDisk ? disk.hostTotalBytes! : Math.max(1, dockerTotal);
  const otherHostDisk = hasHostDisk ? Math.max(0, disk.hostUsedBytes! - dockerTotal) : 0;

  const diskValues: Record<(typeof DISK_SEGMENTS)[number]["id"], number> = {
    images: disk.imagesBytes,
    volumes: disk.volumesBytes,
    containers: disk.containersBytes,
    cache: disk.buildCacheBytes,
    other: otherHostDisk,
  };
  const diskSegments: BarSegment[] = DISK_SEGMENTS.map((seg) => ({
    id: seg.id,
    label: seg.label,
    value: diskValues[seg.id],
    detail: formatGigabytes(diskValues[seg.id]),
    color: seg.color,
  }));

  const rankedParts = [...parts].sort((a, b) => metricValueOf(b, metric) - metricValueOf(a, metric) || a.name.localeCompare(b.name));
  const maxPartMetric = rankedParts.reduce((max, part) => Math.max(max, metricValueOf(part, metric)), 0);

  return (
    <section aria-label="System resources" className="overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <StatusIcon className={cn("size-4 shrink-0", badge.className)} />
          <div>
            <h2 className="font-medium text-sm leading-tight">System resources</h2>
            <p className="text-muted-foreground text-xs">
              Host, services and live sandboxes{updated ? <> · Updated {updated}</> : null}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-muted-foreground text-xs tabular-nums">
          <span>
            {host.cpus} {host.cpus === 1 ? "CPU" : "CPUs"}
          </span>
          <span>·</span>
          <span>{formatGigabytes(host.memoryBytes)} RAM</span>
          {hasHostDisk ? (
            <>
              <span>·</span>
              <span>{formatGigabytes(disk.hostTotalBytes!)} disk</span>
            </>
          ) : null}
        </div>
      </div>

      {health.reasons.length > 0 ? (
        <ul className="flex flex-col gap-1 border-b bg-muted/30 px-4 py-2.5 text-xs">
          {health.reasons.map((reason) => (
            <li className="flex items-center gap-2" key={reason}>
              <span className={cn("size-1.5 shrink-0 rounded-full", health.level === "error" ? "bg-destructive" : "bg-warning")} />
              <span>{reason}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col gap-4 p-4">
        <div className="grid grid-cols-1 gap-3 @3xl:grid-cols-3">
          <StackedCapacityCard
            footer={
              <>
                <span>Services {formatGigabytes(serviceMemory)}</span>
                {sandboxMemory > 0 ? <span>Sandboxes {formatGigabytes(sandboxMemory)}</span> : null}
              </>
            }
            hoveredId={hoveredPartId}
            onHover={setHoveredPartId}
            percent={percentOf(totalMemoryUsed, host.memoryBytes)}
            primary={formatGigabytes(totalMemoryUsed)}
            secondary={`/ ${formatGigabytes(host.memoryBytes)}`}
            segments={memorySegments}
            title="Memory"
            total={host.memoryBytes}
          />

          <StackedCapacityCard
            footer={
              <>
                <span>Services {formatCpuPercent(serviceCpu)}</span>
                {sandboxCpu > 0 ? <span>Sandboxes {formatCpuPercent(sandboxCpu)}</span> : null}
              </>
            }
            hoveredId={hoveredPartId}
            onHover={setHoveredPartId}
            percent={percentOf(totalCpuUsed, cpuCapacity)}
            primary={formatCpuPercent(totalCpuUsed)}
            secondary={`of ${cpuCapacity}% (${host.cpus} ${host.cpus === 1 ? "CPU" : "CPUs"})`}
            segments={cpuSegments}
            title="CPU"
            total={cpuCapacity}
          />

          <StackedCapacityCard
            footer={
              <>
                {diskSegments
                  .filter((seg) => seg.value > 0 && seg.id !== "other")
                  .map((seg) => (
                    <span className="inline-flex items-center gap-1" key={seg.id}>
                      <span className="size-1.5 rounded-full" style={{ backgroundColor: seg.color }} />
                      <span>
                        {seg.label} {seg.detail}
                      </span>
                    </span>
                  ))}
              </>
            }
            hoveredId={hoveredDiskId}
            onHover={setHoveredDiskId}
            percent={hasHostDisk ? percentOf(disk.hostUsedBytes!, disk.hostTotalBytes!) : null}
            primary={hasHostDisk ? formatGigabytes(disk.hostUsedBytes!) : formatGigabytes(dockerTotal)}
            secondary={hasHostDisk ? `/ ${formatGigabytes(disk.hostTotalBytes!)}` : "Docker disk"}
            segments={diskSegments}
            title="Disk"
            total={diskDenominator}
          />
        </div>

        {rankedParts.length > 0 ? (
          <div className="flex flex-col gap-2.5 border-t pt-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium text-xs text-muted-foreground">Usage by part</h3>
              <Tabs onValueChange={(value) => setMetric(value as Metric)} value={metric}>
                <TabsList aria-label="Part metric" size="sm">
                  {METRIC_TABS.map((tab) => (
                    <TabsTab className="px-2 text-xs sm:text-xs" key={tab.id} value={tab.id}>
                      {tab.label}
                    </TabsTab>
                  ))}
                </TabsList>
              </Tabs>
            </div>

            <ul className="flex flex-col gap-2" onPointerLeave={() => setHoveredPartId(null)}>
              {rankedParts.map((part) => {
                const value = metricValueOf(part, metric);
                const width = maxPartMetric > 0 ? (value / maxPartMetric) * 100 : 0;
                const color = colorByPartId.get(part.id) ?? PART_COLORS[0];
                const dimmed = hoveredPartId !== null && hoveredPartId !== part.id;
                return (
                  <li
                    className={cn(
                      "grid grid-cols-[minmax(8rem,12rem)_minmax(0,1fr)_auto] items-center gap-3 rounded-md px-1.5 py-1 transition-opacity",
                      dimmed ? "opacity-45" : "opacity-100",
                    )}
                    data-graph-part={part.name}
                    key={part.id}
                    onPointerEnter={() => setHoveredPartId(part.id)}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                      <span className="truncate font-mono text-xs" title={`${part.name} (${part.state})`}>
                        {part.name}
                      </span>
                      {part.kind === "sandbox" ? (
                        <span className="shrink-0 rounded bg-muted px-1 py-0.5 text-[10px] text-muted-foreground">sandbox</span>
                      ) : null}
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted/70">
                      <motion.div
                        animate={{ width: `${width}%` }}
                        className="h-full rounded-full"
                        initial={false}
                        style={{ backgroundColor: color }}
                        transition={transition}
                      />
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-right text-xs tabular-nums">
                      <span className={cn("w-16", metric === "memory" ? "font-medium text-foreground" : "text-muted-foreground")}>
                        {formatGigabytes(part.memoryBytes)}
                      </span>
                      <span className={cn("w-12", metric === "cpu" ? "font-medium text-foreground" : "text-muted-foreground")}>
                        {formatCpuPercent(part.cpuPercent)}
                      </span>
                      <span className={cn("hidden w-16 @xl:inline", metric === "disk" ? "font-medium text-foreground" : "text-muted-foreground")}>
                        {formatGigabytes(part.diskBytes)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
