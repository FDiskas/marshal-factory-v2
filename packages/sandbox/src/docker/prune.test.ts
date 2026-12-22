import { describe, expect, test } from "bun:test";
import { DockerEngine, type EngineFetch } from "./engine";
import { runDockerPrune } from "./prune";

describe("runDockerPrune", () => {
  test("prunes containers, dangling images, build cache, and anonymous volumes in order without touching named volumes", async () => {
    const calls: { method: string; path: string; search: string }[] = [];
    const responses: Record<string, unknown> = {
      "/containers/prune": { ContainersDeleted: ["c1", "c2"], SpaceReclaimed: 1000 },
      "/images/prune": { ImagesDeleted: [{ Deleted: "sha256:aaa" }], SpaceReclaimed: 2000 },
      "/build/prune": { SpaceReclaimed: 3000 },
      "/volumes/prune": { VolumesDeleted: ["anon1"], SpaceReclaimed: 4000 },
    };

    const fetchFn: EngineFetch = async (url, init) => {
      const parsed = new URL(url);
      calls.push({ method: init?.method ?? "GET", path: parsed.pathname, search: parsed.search });
      return new Response(JSON.stringify(responses[parsed.pathname] ?? {}), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const engine = new DockerEngine({ kind: "unix", socket: "/var/run/docker.sock" }, fetchFn);
    const result = await runDockerPrune(engine);

    expect(calls).toEqual([
      { method: "POST", path: "/containers/prune", search: "" },
      { method: "POST", path: "/images/prune", search: `?filters=${encodeURIComponent(JSON.stringify({ dangling: ["true"] }))}` },
      { method: "POST", path: "/build/prune", search: "" },
      { method: "POST", path: "/volumes/prune", search: "" },
    ]);
    expect(result).toEqual({
      containersDeleted: 2,
      imagesDeleted: 1,
      volumesDeleted: 1,
      reclaimedBytes: 10_000,
    });
  });

  test("handles empty or null Docker prune responses cleanly", async () => {
    const fetchFn: EngineFetch = async () =>
      new Response(JSON.stringify({ ContainersDeleted: null, ImagesDeleted: null, VolumesDeleted: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });

    const engine = new DockerEngine({ kind: "unix", socket: "/var/run/docker.sock" }, fetchFn);
    expect(await runDockerPrune(engine)).toEqual({
      containersDeleted: 0,
      imagesDeleted: 0,
      volumesDeleted: 0,
      reclaimedBytes: 0,
    });
  });
});
