import { describe, expect, test } from "bun:test";
import { DockerEngine, type EngineFetch } from "./engine";
import { collectDockerResources } from "./resources";

const GIB = 1024 ** 3;

function fakeEngine(routes: Record<string, { status?: number; body: unknown }>): DockerEngine {
  const fetchFn: EngineFetch = async (url) => {
    const parsed = new URL(url);
    const key = `${parsed.pathname}${parsed.search}`;
    const match = routes[key] ?? routes[parsed.pathname];
    if (!match) return new Response(JSON.stringify({ message: `unexpected ${key}` }), { status: 404 });
    return new Response(JSON.stringify(match.body), {
      status: match.status ?? 200,
      headers: { "content-type": "application/json" },
    });
  };
  return new DockerEngine({ kind: "unix", socket: "/var/run/docker.sock" }, fetchFn);
}

describe("collectDockerResources", () => {
  test("reads host capacity, Compose services in the same project, scoped sandboxes, and disk usage", async () => {
    const engine = fakeEngine({
      "/info": { body: { NCPU: 4, MemTotal: 16 * GIB } },
      "/containers/json": {
        body: [
          {
            Id: "aaaa111122223333",
            State: "running",
            Labels: { "com.docker.compose.project": "factory", "com.docker.compose.service": "workflows" },
            Mounts: [],
          },
          {
            Id: "bbbb111122223333",
            State: "running",
            Labels: { "com.docker.compose.project": "factory", "com.docker.compose.service": "db" },
            Mounts: [{ Type: "volume", Name: "factory_factory-db" }],
          },
          {
            Id: "cccc111122223333",
            State: "running",
            Labels: { "com.docker.compose.project": "other-app", "com.docker.compose.service": "web" },
            Mounts: [],
          },
          {
            Id: "dddd111122223333",
            State: "running",
            Labels: { "factory.scope": "factory", "factory.sandbox": "sbx-1", "factory.name": "job-42" },
            Mounts: [],
          },
          {
            Id: "eeee111122223333",
            State: "running",
            Labels: { "factory.scope": "other-scope", "factory.sandbox": "sbx-2", "factory.name": "other-job" },
            Mounts: [],
          },
        ],
      },
      "/system/df": {
        body: {
          LayersSize: 6 * GIB,
          Containers: [
            { Id: "aaaa111122223333", SizeRw: 100_000_000 },
            { Id: "bbbb111122223333", SizeRw: 50_000_000 },
            { Id: "dddd111122223333", SizeRw: 250_000_000 },
          ],
          Volumes: [{ Name: "factory_factory-db", UsageData: { Size: 2 * GIB } }],
          BuildCache: [{ Size: 500_000_000 }],
        },
      },
      "/containers/aaaa111122223333/stats": {
        body: {
          cpu_stats: { cpu_usage: { total_usage: 250_000_000 }, system_cpu_usage: 2_000_000_000, online_cpus: 4 },
          precpu_stats: { cpu_usage: { total_usage: 200_000_000 }, system_cpu_usage: 1_000_000_000 },
          memory_stats: { usage: 600_000_000, limit: 16 * GIB, stats: { inactive_file: 100_000_000 } },
        },
      },
      "/containers/bbbb111122223333/stats": {
        body: {
          cpu_stats: { cpu_usage: { total_usage: 125_000_000 }, system_cpu_usage: 2_000_000_000, online_cpus: 4 },
          precpu_stats: { cpu_usage: { total_usage: 100_000_000 }, system_cpu_usage: 1_000_000_000 },
          memory_stats: { usage: 1_000_000_000, limit: 2 * GIB, stats: { cache: 200_000_000 } },
        },
      },
      "/containers/dddd111122223333/stats": {
        body: {
          cpu_stats: { cpu_usage: { total_usage: 300_000_000 }, system_cpu_usage: 2_000_000_000, online_cpus: 4 },
          precpu_stats: { cpu_usage: { total_usage: 200_000_000 }, system_cpu_usage: 1_000_000_000 },
          memory_stats: { usage: 900_000_000, limit: 4 * GIB, stats: { inactive_file: 100_000_000 } },
        },
      },
    });

    const reading = await collectDockerResources(engine, {
      scope: "factory",
      hostname: "aaaa11112222",
      readHostDisk: () => ({ totalBytes: 100 * GIB, usedBytes: 40 * GIB }),
    });

    expect(reading.host).toEqual({ cpus: 4, memoryBytes: 16 * GIB });
    expect(reading.disk).toEqual({
      containersBytes: 400_000_000,
      imagesBytes: 6 * GIB,
      volumesBytes: 2 * GIB,
      buildCacheBytes: 500_000_000,
      hostTotalBytes: 100 * GIB,
      hostUsedBytes: 40 * GIB,
    });
    expect(reading.parts).toEqual([
      {
        id: "bbbb11112222",
        name: "db",
        kind: "service",
        state: "running",
        cpuPercent: 10,
        memoryBytes: 800_000_000,
        memoryLimitBytes: 2 * GIB,
        diskBytes: 50_000_000 + 2 * GIB,
      },
      {
        id: "aaaa11112222",
        name: "workflows",
        kind: "service",
        state: "running",
        cpuPercent: 20,
        memoryBytes: 500_000_000,
        memoryLimitBytes: null,
        diskBytes: 100_000_000,
      },
      {
        id: "dddd11112222",
        name: "job-42",
        kind: "sandbox",
        state: "running",
        cpuPercent: 40,
        memoryBytes: 800_000_000,
        memoryLimitBytes: 4 * GIB,
        diskBytes: 250_000_000,
      },
    ]);
  });

  test("handles stopped containers and missing stats without failing", async () => {
    const engine = fakeEngine({
      "/info": { body: { NCPU: 2, MemTotal: 8 * GIB } },
      "/containers/json": {
        body: [
          {
            Id: "1111222233334444",
            State: "exited",
            Labels: { "com.docker.compose.service": "web" },
            Mounts: [],
          },
          {
            Id: "5555666677778888",
            State: "running",
            Labels: { "factory.scope": "factory", "factory.sandbox": "sbx-vanished" },
            Mounts: [],
          },
        ],
      },
      "/system/df": {
        body: {
          LayersSize: 0,
          Containers: [{ Id: "1111222233334444", SizeRw: 12_000 }],
          Volumes: [{ Name: "unmeasured", UsageData: { Size: -1 } }],
        },
      },
      "/containers/5555666677778888/stats": { status: 404, body: { message: "No such container" } },
    });

    const reading = await collectDockerResources(engine, { scope: "factory" });
    expect(reading.disk.hostTotalBytes).toBeNull();
    expect(reading.disk.volumesBytes).toBe(0);
    expect(reading.parts).toEqual([
      {
        id: "111122223333",
        name: "web",
        kind: "service",
        state: "exited",
        cpuPercent: 0,
        memoryBytes: 0,
        memoryLimitBytes: null,
        diskBytes: 12_000,
      },
      {
        id: "555566667777",
        name: "sbx-vanished",
        kind: "sandbox",
        state: "running",
        cpuPercent: 0,
        memoryBytes: 0,
        memoryLimitBytes: null,
        diskBytes: 0,
      },
    ]);
  });
});
