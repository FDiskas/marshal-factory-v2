import { SandboxGroupId, type SandboxId } from "@factory/core";
import { docker, dockerHost } from "@factory/testing";
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { hasEnded, statusOf } from "../api";
import { SandboxClient } from "../client";
import { DOCKER_GROUP, DockerSandboxApi, dockerSandboxConfig } from "./api";
import { nodeFetch } from "./node-fetch";
import { firstTarEntry, tarFile } from "./tar";

const IMAGE = "debian:bookworm-slim";
const GROUP = SandboxGroupId.parse(DOCKER_GROUP);

test("a tar of one file reads back as that file, a long path included", () => {
  const data = new Uint8Array([0, 1, 2, 255, ...new TextEncoder().encode("héllo")]);
  const long = `${"a".repeat(90)}/${"b".repeat(60)}/${"c".repeat(80)}.json`;
  for (const path of ["opt/factory/x.json", long]) {
    const entry = firstTarEntry(tarFile(path, data));
    expect(entry.kind === "file" && [...entry.data]).toEqual([...data]);
  }
  expect(() => tarFile("x".repeat(300), data)).toThrow("too long");
});

describe("Docker sandboxes", () => {
  const scope = `test-${randomBytes(4).toString("hex")}`;
  const env = { DOCKER_HOST: "", FACTORY_SANDBOX_IMAGE: IMAGE, FACTORY_SANDBOX_SCOPE: scope };
  let api: DockerSandboxApi;
  let other: DockerSandboxApi;
  let sandboxes: SandboxClient;

  beforeAll(() => {
    env.DOCKER_HOST = dockerHost();
    docker(["image", "inspect", IMAGE], `the Docker sandbox tests need the ${IMAGE} image`);
    api = new DockerSandboxApi(dockerSandboxConfig(env));
    other = new DockerSandboxApi(dockerSandboxConfig({ ...env, FACTORY_SANDBOX_SCOPE: `${scope}-other` }));
    sandboxes = new SandboxClient(api, { pollMs: 50 });
  });
  afterAll(() => {
    const leftovers = docker(["ps", "-aq", "--filter", `label=factory.scope=${scope}`]).split("\n").filter(Boolean);
    if (leftovers.length > 0) docker(["rm", "-f", "-v", ...leftovers]);
    const images = docker(["images", "-q", "--filter", `label=factory.scope=${scope}`]).split("\n").filter(Boolean);
    if (images.length > 0) docker(["rmi", "-f", ...new Set(images)]);
  });

  const make = (name: string, networkPolicy: Parameters<SandboxClient["create"]>[0]["networkPolicy"] = { type: "allow-all" }) =>
    sandboxes.create({ name, groupId: GROUP, source: { kind: "base-image" }, networkPolicy });

  test("a sandbox runs commands with their output, stream by stream, and their exit code", async () => {
    const sandbox = await make("job-1");
    expect(sandbox).toMatchObject({ name: "job-1", groupId: GROUP, status: "running", networkPolicy: { type: "allow-all" } });
    const seen: string[] = [];
    const code = await sandboxes.execStream(sandbox.id, `echo out; echo err >&2; printf 'h\\xc3'; printf '\\xa9llo'; exit 3`, { onData: (stream, data) => seen.push(`${stream}:${data}`) });
    expect(code).toBe(3);
    expect(seen.filter((line) => line.startsWith("stderr"))).toEqual(["stderr:err\n"]);
    expect(seen.filter((line) => line.startsWith("stdout")).join("").replaceAll("stdout:", "")).toBe("out\nhéllo");
    expect(await sandboxes.execOrThrow(sandbox.id, "id -u && echo $HOME")).toBe("0\n/root\n");
  }, 60_000);

  test("under Node's transport, as the dashboard runs, exec streams, files read back, and a 404 or a 204 is answered", async () => {
    const viaNode = new SandboxClient(new DockerSandboxApi(dockerSandboxConfig(env), nodeFetch), { pollMs: 50 });
    const sandbox = await viaNode.create({ name: "job-node", groupId: GROUP, source: { kind: "base-image" }, networkPolicy: { type: "allow-all" } });
    expect(await viaNode.execOrThrow(sandbox.id, "echo node")).toBe("node\n");
    await viaNode.writeFile(sandbox.id, "/tmp/node.txt", "hi");
    expect(new TextDecoder().decode(await viaNode.readFile(sandbox.id, "/tmp/node.txt"))).toBe("hi");
    expect(statusOf(await viaNode.readFile(sandbox.id, "/nope").catch((error: unknown) => error))).toBe(404);
    await viaNode.terminate(sandbox.id);
  }, 60_000);

  test("files go in and come out byte for byte, and a missing path or a directory is refused", async () => {
    const sandbox = await make("job-files");
    const bytes = new Uint8Array(70_000).map((_, i) => i % 251);
    await sandboxes.execOrThrow(sandbox.id, "install -d -m 0700 /opt/factory/staging");
    await sandboxes.writeFile(sandbox.id, "/opt/factory/staging/input.bin", bytes);
    expect([...(await sandboxes.readFile(sandbox.id, "/opt/factory/staging/input.bin"))]).toEqual([...bytes]);
    await sandboxes.writeFile(sandbox.id, "/opt/factory/new-dir/note.txt", "hi");
    expect(await sandboxes.execOrThrow(sandbox.id, "cat /opt/factory/new-dir/note.txt && stat -c %u /opt/factory/new-dir/note.txt")).toBe("hi0\n");
    expect(statusOf(await sandboxes.readFile(sandbox.id, "/nope").catch((error: unknown) => error))).toBe(404);
    expect(statusOf(await sandboxes.readFile(sandbox.id, "/opt").catch((error: unknown) => error))).toBe(400);
  }, 60_000);

  test("an aborted exec leaves its command running, as a dropped connection would", async () => {
    const sandbox = await make("job-abort");
    const abort = new AbortController();
    const running = sandboxes.exec(sandbox.id, "sleep 1; touch /tmp/finished", { signal: abort.signal });
    await new Promise((resolve) => setTimeout(resolve, 300));
    abort.abort();
    await running.catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    expect((await sandboxes.exec(sandbox.id, "test -f /tmp/finished")).exitCode).toBe(0);
  }, 60_000);

  test("a deny-all sandbox has no network but loopback", async () => {
    const sandbox = await make("job-offline", { type: "deny-all" });
    expect(sandbox.networkPolicy).toEqual({ type: "deny-all" });
    expect((await sandboxes.execOrThrow(sandbox.id, "ls /sys/class/net")).trim()).toBe("lo");
  }, 60_000);

  test("sandboxes are found by name within their scope only, and a stopped one resumes on its next exec", async () => {
    const a = await make("shared-name");
    const b = await make("shared-name");
    expect((await sandboxes.listAll({ name: "shared-name" })).map((s) => s.id).sort()).toEqual([a.id, b.id].sort());
    expect(await other.list({ name: "shared-name" })).toEqual([]);
    expect(statusOf(await other.get(a.id).catch((error: unknown) => error))).toBe(404);
    docker(["stop", "-t", "0", `factory-${a.id}`]);
    expect((await sandboxes.get(a.id)).status).toBe("suspended");
    expect(await sandboxes.execOrThrow(a.id, "echo back")).toBe("back\n");
    expect((await sandboxes.get(a.id)).status).toBe("running");
  }, 60_000);

  test("a snapshot carries the filesystem into new sandboxes, which outlive its deletion", async () => {
    const builder = await make("builder");
    await sandboxes.execOrThrow(builder.id, "mkdir -p /opt/factory && echo provisioned > /opt/factory/marker");
    const snapshot = await sandboxes.snapshot(builder.id, { name: "base x", ttlSeconds: 0 });
    expect(snapshot).toMatchObject({ groupId: GROUP, status: "available" });
    expect(statusOf(await other.snapshots.get({ sandboxGroupId: GROUP, snapshotId: snapshot.id }).catch((error: unknown) => error)), "another scope does not see it").toBe(404);
    await sandboxes.terminate(builder.id);
    const job = await sandboxes.create({ name: "from-snapshot", groupId: GROUP, source: { kind: "snapshot", snapshotId: snapshot.id }, networkPolicy: { type: "allow-all" } });
    expect(await sandboxes.execOrThrow(job.id, "cat /opt/factory/marker")).toBe("provisioned\n");
    await sandboxes.deleteSnapshot(GROUP, snapshot.id);
    expect(await sandboxes.getSnapshot(GROUP, snapshot.id)).toBeNull();
    await sandboxes.deleteSnapshot(GROUP, snapshot.id);
    expect(await sandboxes.execOrThrow(job.id, "cat /opt/factory/marker")).toBe("provisioned\n");
    expect(statusOf(await api.create({ sandboxGroupId: GROUP, snapshotId: snapshot.id, networkPolicy: { type: "allow-all" } }).catch((error: unknown) => error))).toBe(404);
  }, 120_000);

  test("a terminated sandbox is gone: reads answer 404 and an exec reports it ended", async () => {
    const sandbox = await make("job-gone");
    await sandboxes.terminate(sandbox.id);
    await sandboxes.terminate(sandbox.id);
    const error = await sandboxes.exec(sandbox.id as SandboxId, "true").catch((e: unknown) => e);
    expect(hasEnded(error)).toBe(true);
    expect(statusOf(await sandboxes.get(sandbox.id).catch((e: unknown) => e))).toBe(404);
  }, 60_000);

  test("the one group is the default, with the configured limit", async () => {
    expect(await sandboxes.groups()).toEqual([{ id: GROUP, isDefault: true, concurrencyLimit: "none" }]);
    const limited = new SandboxClient(new DockerSandboxApi(dockerSandboxConfig({ ...env, FACTORY_SANDBOX_LIMIT: "8" })));
    expect(await limited.groups()).toEqual([{ id: GROUP, isDefault: true, concurrencyLimit: 8 }]);
  });
});
