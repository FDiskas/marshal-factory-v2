import type { DiskUsage, ResourcePart, ResourcesReading } from "@factory/core";
import { statfsSync } from "node:fs";
import { hostname as osHostname } from "node:os";
import { dockerSandboxConfig } from "./api";
import { type DockerEndpoint, DockerEngine } from "./engine";

type Env = Record<string, string | undefined>;
type Labels = Record<string, string | undefined>;

const COMPOSE_PROJECT_LABEL = "com.docker.compose.project";
const COMPOSE_SERVICE_LABEL = "com.docker.compose.service";
const FACTORY_SCOPE_LABEL = "factory.scope";
const FACTORY_SANDBOX_LABEL = "factory.sandbox";
const FACTORY_NAME_LABEL = "factory.name";

const KNOWN_FACTORY_SERVICES: ReadonlySet<string> = new Set(["web", "workflows", "reconcile", "db", "postgres", "redis"]);
const CPU_PERCENT_PRECISION = 10;
const MIN_HOST_CPUS = 1;
const MIN_HOST_MEMORY_BYTES = 1;

interface DockerInfo {
  NCPU?: number;
  MemTotal?: number;
}

interface DockerMount {
  Type?: string;
  Name?: string;
}

interface DockerContainer {
  Id: string;
  State: string;
  Labels?: Labels | null;
  Mounts?: DockerMount[] | null;
}

interface DockerStats {
  cpu_stats?: {
    cpu_usage?: { total_usage?: number; percpu_usage?: number[] };
    system_cpu_usage?: number;
    online_cpus?: number;
  };
  precpu_stats?: {
    cpu_usage?: { total_usage?: number };
    system_cpu_usage?: number;
  };
  memory_stats?: {
    usage?: number;
    limit?: number;
    stats?: { inactive_file?: number; cache?: number };
  };
}

interface DockerSystemDf {
  LayersSize?: number;
  Images?: { Size?: number }[] | null;
  Containers?: { Id: string; SizeRw?: number }[] | null;
  Volumes?: { Name: string; UsageData?: { Size?: number } | null }[] | null;
  BuildCache?: { Size?: number }[] | null;
}

export interface HostDiskStats {
  totalBytes: number;
  usedBytes: number;
}

export interface CollectResourcesOptions {
  scope: string;
  hostname?: string;
  readHostDisk?: () => HostDiskStats | null;
}

function nonNegativeInt(value: number | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value);
}

function calculateCpuPercent(stats: DockerStats): number {
  const cpuUsage = stats.cpu_stats?.cpu_usage?.total_usage ?? 0;
  const preCpuUsage = stats.precpu_stats?.cpu_usage?.total_usage ?? 0;
  const systemUsage = stats.cpu_stats?.system_cpu_usage ?? 0;
  const preSystemUsage = stats.precpu_stats?.system_cpu_usage ?? 0;
  const cpuDelta = cpuUsage - preCpuUsage;
  const systemDelta = systemUsage - preSystemUsage;
  if (cpuDelta <= 0 || systemDelta <= 0) return 0;
  const onlineCpus = stats.cpu_stats?.online_cpus ?? stats.cpu_stats?.cpu_usage?.percpu_usage?.length ?? MIN_HOST_CPUS;
  return Math.round((cpuDelta / systemDelta) * onlineCpus * 100 * CPU_PERCENT_PRECISION) / CPU_PERCENT_PRECISION;
}

function calculateMemoryUsage(stats: DockerStats, hostMemoryBytes: number): { memoryBytes: number; memoryLimitBytes: number | null } {
  const rawUsage = stats.memory_stats?.usage ?? 0;
  const cache = stats.memory_stats?.stats?.inactive_file ?? stats.memory_stats?.stats?.cache ?? 0;
  const memoryBytes = nonNegativeInt(rawUsage - cache);
  const rawLimit = stats.memory_stats?.limit;
  const memoryLimitBytes = typeof rawLimit === "number" && rawLimit > 0 && rawLimit < hostMemoryBytes ? Math.round(rawLimit) : null;
  return { memoryBytes, memoryLimitBytes };
}

function detectComposeProject(containers: readonly DockerContainer[], hostname: string | undefined): string | null {
  if (!hostname) return null;
  const self = containers.find((container) => container.Id.startsWith(hostname));
  return self?.Labels?.[COMPOSE_PROJECT_LABEL] ?? null;
}

interface SelectedContainer {
  container: DockerContainer;
  name: string;
  kind: ResourcePart["kind"];
}

function selectTrackedContainers(containers: readonly DockerContainer[], options: CollectResourcesOptions): SelectedContainer[] {
  const project = detectComposeProject(containers, options.hostname);
  const selected: SelectedContainer[] = [];
  for (const container of containers) {
    const labels = container.Labels ?? {};
    const serviceName = labels[COMPOSE_SERVICE_LABEL];
    const inComposeProject = project !== null ? labels[COMPOSE_PROJECT_LABEL] === project : Boolean(serviceName && KNOWN_FACTORY_SERVICES.has(serviceName));
    if (serviceName && inComposeProject) {
      selected.push({ container, name: serviceName, kind: "service" });
      continue;
    }
    const sandboxId = labels[FACTORY_SANDBOX_LABEL];
    if (sandboxId && labels[FACTORY_SCOPE_LABEL] === options.scope) {
      selected.push({ container, name: labels[FACTORY_NAME_LABEL] || sandboxId, kind: "sandbox" });
    }
  }
  return selected;
}

function containerDiskBytes(container: DockerContainer, rwById: ReadonlyMap<string, number>, volumeByName: ReadonlyMap<string, number>): number {
  const rwBytes = rwById.get(container.Id) ?? 0;
  let volumeBytes = 0;
  for (const mount of container.Mounts ?? []) {
    if (mount.Type === "volume" && mount.Name) volumeBytes += volumeByName.get(mount.Name) ?? 0;
  }
  return rwBytes + volumeBytes;
}

function summarizeDisk(df: DockerSystemDf, hostDisk: HostDiskStats | null): DiskUsage {
  const containersBytes = (df.Containers ?? []).reduce((sum, item) => sum + nonNegativeInt(item.SizeRw), 0);
  const imagesBytes =
    typeof df.LayersSize === "number" && df.LayersSize >= 0
      ? Math.round(df.LayersSize)
      : (df.Images ?? []).reduce((sum, item) => sum + nonNegativeInt(item.Size), 0);
  const volumesBytes = (df.Volumes ?? []).reduce((sum, item) => sum + nonNegativeInt(item.UsageData?.Size), 0);
  const buildCacheBytes = (df.BuildCache ?? []).reduce((sum, item) => sum + nonNegativeInt(item.Size), 0);
  return {
    containersBytes,
    imagesBytes,
    volumesBytes,
    buildCacheBytes,
    hostTotalBytes: hostDisk && hostDisk.totalBytes > 0 ? Math.round(hostDisk.totalBytes) : null,
    hostUsedBytes: hostDisk && hostDisk.totalBytes > 0 ? nonNegativeInt(hostDisk.usedBytes) : null,
  };
}

async function readContainerStats(engine: DockerEngine, container: DockerContainer): Promise<DockerStats | null> {
  if (container.State !== "running") return null;
  try {
    return await engine.json<DockerStats>("GET", `/containers/${encodeURIComponent(container.Id)}/stats`, { query: { stream: false } });
  } catch {
    return null;
  }
}

function compareParts(a: ResourcePart, b: ResourcePart): number {
  if (a.kind !== b.kind) return a.kind === "service" ? -1 : 1;
  return a.name.localeCompare(b.name);
}

/** Reads local root filesystem capacity only when talking to a local Docker socket. */
export function localHostDisk(endpoint: DockerEndpoint): HostDiskStats | null {
  if (endpoint.kind !== "unix") return null;
  try {
    const fs = statfsSync("/");
    const totalBytes = fs.bsize * fs.blocks;
    const freeBytes = fs.bsize * fs.bavail;
    return totalBytes > 0 ? { totalBytes, usedBytes: Math.max(0, totalBytes - freeBytes) } : null;
  } catch {
    return null;
  }
}

/** Queries Docker Engine for host capacity, disk breakdown, and per-service / per-sandbox usage. */
export async function collectDockerResources(engine: DockerEngine, options: CollectResourcesOptions): Promise<ResourcesReading> {
  const [info, containers, df] = await Promise.all([
    engine.json<DockerInfo>("GET", "/info"),
    engine.json<DockerContainer[]>("GET", "/containers/json", { query: { all: true } }),
    engine.json<DockerSystemDf>("GET", "/system/df"),
  ]);
  const host = {
    cpus: Math.max(MIN_HOST_CPUS, nonNegativeInt(info.NCPU)),
    memoryBytes: Math.max(MIN_HOST_MEMORY_BYTES, nonNegativeInt(info.MemTotal)),
  };
  const rwById = new Map((df.Containers ?? []).map((item) => [item.Id, nonNegativeInt(item.SizeRw)]));
  const volumeByName = new Map((df.Volumes ?? []).map((item) => [item.Name, nonNegativeInt(item.UsageData?.Size)]));
  const tracked = selectTrackedContainers(containers, options);
  const parts = await Promise.all(
    tracked.map(async ({ container, name, kind }): Promise<ResourcePart> => {
      const stats = await readContainerStats(engine, container);
      const { memoryBytes, memoryLimitBytes } = stats ? calculateMemoryUsage(stats, host.memoryBytes) : { memoryBytes: 0, memoryLimitBytes: null };
      return {
        id: container.Id.slice(0, 12),
        name,
        kind,
        state: container.State,
        cpuPercent: stats ? calculateCpuPercent(stats) : 0,
        memoryBytes,
        memoryLimitBytes,
        diskBytes: containerDiskBytes(container, rwById, volumeByName),
      };
    }),
  );
  return {
    host,
    disk: summarizeDisk(df, options.readHostDisk?.() ?? null),
    parts: parts.sort(compareParts),
  };
}

export function readDockerResources(env: Env): Promise<ResourcesReading> {
  const config = dockerSandboxConfig(env);
  const engine = new DockerEngine(config.endpoint);
  return collectDockerResources(engine, {
    scope: config.scope,
    hostname: osHostname(),
    readHostDisk: () => localHostDisk(config.endpoint),
  });
}
