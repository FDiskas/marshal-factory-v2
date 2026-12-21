import { randomBytes } from "node:crypto";
import type { ApiNetworkPolicy, SandboxApi, SandboxCreateInput, SandboxStatus, SnapshotCreateInput, SnapshotRef } from "../api";
import { tarFile, firstTarEntry } from "./tar";
import { bodyChunks, demux, DockerEngine, type DockerEndpoint, DockerError, dockerEndpoint, type EngineFetch, engineFetch } from "./engine";

type Env = Record<string, string | undefined>;

/** Every sandbox is in this one group: a Docker host has no sandbox groups of its own. */
export const DOCKER_GROUP = "sbg-docker";

const LABEL = {
  scope: "factory.scope",
  sandbox: "factory.sandbox",
  name: "factory.name",
  group: "factory.group",
  network: "factory.network",
  expiresAt: "factory.expires-at",
  snapshot: "factory.snapshot",
} as const;

const SNAPSHOT_REPO = "factory-snapshot";
const containerOf = (sandboxId: string) => `factory-${sandboxId}`;
const imageOf = (snapshotId: string) => `${SNAPSHOT_REPO}:${snapshotId}`;

export interface DockerSandboxConfig {
  endpoint: DockerEndpoint;
  /** Labels every sandbox and snapshot, so factories sharing a Docker host never see, sweep or expire each other's. */
  scope: string;
  /** What a sandbox starts from when it starts from no snapshot. It needs bash, node 22 and apt, as base.sh expects. */
  baseImage: string;
  /** The network an open sandbox joins; a deny-all one has none. */
  network: string;
  /** An OCI runtime such as runsc (gVisor), for isolation stronger than plain containers. */
  runtime: string | null;
  platform: string | null;
  memoryBytes: number | null;
  nanoCpus: number | null;
  pidsLimit: number | null;
  /** The group's cap on sandboxes, as /health reports it. Null means none. */
  limit: number | null;
}

function positive(env: Env, name: string, parse: (raw: string) => number = Number): number | null {
  const raw = env[name];
  if (raw === undefined || raw === "") return null;
  const value = parse(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number, not ${raw}`);
  return value;
}

export function dockerSandboxConfig(env: Env): DockerSandboxConfig {
  const memoryMb = positive(env, "FACTORY_SANDBOX_MEMORY_MB");
  const cpus = positive(env, "FACTORY_SANDBOX_CPUS");
  return {
    endpoint: dockerEndpoint(env),
    scope: env.FACTORY_SANDBOX_SCOPE || "factory",
    baseImage: env.FACTORY_SANDBOX_IMAGE || "node:22-bookworm",
    network: env.FACTORY_SANDBOX_NETWORK || "bridge",
    runtime: env.FACTORY_SANDBOX_RUNTIME || null,
    platform: env.FACTORY_SANDBOX_PLATFORM || null,
    memoryBytes: memoryMb === null ? null : Math.round(memoryMb * 1024 * 1024),
    nanoCpus: cpus === null ? null : Math.round(cpus * 1e9),
    pidsLimit: positive(env, "FACTORY_SANDBOX_PIDS_LIMIT"),
    limit: positive(env, "FACTORY_SANDBOX_LIMIT"),
  };
}

type Labels = Record<string, string | undefined>;

interface Inspect {
  Id: string;
  Created: string;
  State: { Status: string; Paused?: boolean };
  Config: { Labels?: Labels | null };
}

interface Listed {
  Id: string;
  Created: number;
  State: string;
  Labels?: Labels | null;
}

interface ImageInspect {
  Id: string;
  Size?: number;
  Config?: { Labels?: Labels | null };
}

const STATUS: Readonly<Record<string, SandboxStatus>> = {
  created: "creating",
  running: "running",
  paused: "suspended",
  restarting: "resuming",
  removing: "terminated",
  exited: "suspended",
  dead: "errored",
};

const policyOf = (labels: Labels): ApiNetworkPolicy => {
  try {
    return JSON.parse(labels[LABEL.network] ?? "") as ApiNetworkPolicy;
  } catch {
    return { type: "allow-all" };
  }
};

function view(labels: Labels, state: string, created: Date) {
  return {
    id: labels[LABEL.sandbox],
    name: labels[LABEL.name] || null,
    sandboxGroupId: labels[LABEL.group] ?? DOCKER_GROUP,
    status: STATUS[state] ?? "errored",
    networkPolicy: policyOf(labels),
    createdAt: Number.isNaN(created.getTime()) ? null : created.toISOString(),
  };
}

const notFound = (what: string) => new DockerError(404, `${what} not found`);

const expired = (labels: Labels | null | undefined, now: number) => {
  const at = Number(labels?.[LABEL.expiresAt] ?? 0);
  return at > 0 && at < now;
};

/**
 * Sandboxes as Docker containers on one host. A container sleeps under an init process, and everything runs in it
 * through exec, as on a hosted sandbox. A snapshot is a committed image. A stopped container counts as suspended and is
 * started again by the next exec. Allow-list egress is not enforced: such a sandbox joins the open network.
 */
export class DockerSandboxApi implements SandboxApi {
  private readonly engine: DockerEngine;
  private warnedOpenEgress = false;

  constructor(
    private readonly config: DockerSandboxConfig,
    fetchFn: EngineFetch = engineFetch,
    private readonly now: () => number = Date.now,
  ) {
    this.engine = new DockerEngine(config.endpoint, fetchFn);
  }

  async create(input: SandboxCreateInput) {
    void this.collectExpired();
    if (input.networkPolicy.type === "allow-list" && !this.warnedOpenEgress) {
      this.warnedOpenEgress = true;
      console.warn(JSON.stringify({ level: "warn", component: "sandbox", msg: "allow-list egress is not enforced on Docker; the sandbox joins the open network", network: this.config.network }));
    }
    const id = `sbx-${randomBytes(10).toString("hex")}`;
    const image = input.snapshotId ? imageOf(input.snapshotId) : this.config.baseImage;
    if (input.snapshotId && !(await this.imageInfo(image))) throw notFound(`snapshot ${input.snapshotId}`);
    const labels: Record<string, string> = {
      [LABEL.scope]: this.config.scope,
      [LABEL.sandbox]: id,
      [LABEL.name]: input.name ?? "",
      [LABEL.group]: input.sandboxGroupId,
      [LABEL.network]: JSON.stringify(input.networkPolicy),
      [LABEL.expiresAt]: input.timeoutSeconds ? String(this.now() + input.timeoutSeconds * 1_000) : "0",
    };
    const body = {
      Image: image,
      Entrypoint: ["sleep"],
      Cmd: ["infinity"],
      Env: Object.entries(input.env ?? {}).map(([key, value]) => `${key}=${value}`),
      Labels: labels,
      HostConfig: {
        Init: true,
        NetworkMode: input.networkPolicy.type === "deny-all" ? "none" : this.config.network,
        RestartPolicy: { Name: "unless-stopped" },
        SecurityOpt: ["no-new-privileges"],
        ...(this.config.runtime ? { Runtime: this.config.runtime } : {}),
        ...(this.config.memoryBytes ? { Memory: this.config.memoryBytes } : {}),
        ...(this.config.nanoCpus ? { NanoCpus: this.config.nanoCpus } : {}),
        ...(this.config.pidsLimit ? { PidsLimit: this.config.pidsLimit } : {}),
      },
    };
    const query = { name: containerOf(id), ...(this.config.platform ? { platform: this.config.platform } : {}) };
    try {
      await this.engine.call("POST", "/containers/create", { query, json: body });
    } catch (error) {
      if (!(error instanceof DockerError && error.statusCode === 404) || input.snapshotId) throw error;
      await this.pull(image);
      await this.engine.call("POST", "/containers/create", { query, json: body });
    }
    await this.engine.call("POST", `/containers/${containerOf(id)}/start`);
    return this.get(id);
  }

  async get(sandboxId: string) {
    const found = await this.inspect(sandboxId);
    return view(found.Config.Labels ?? {}, found.State.Status, new Date(found.Created));
  }

  async list(input: { status?: SandboxStatus[]; name?: string; limit?: number; cursor?: string }) {
    const filters = { label: [`${LABEL.scope}=${this.config.scope}`, LABEL.sandbox, ...(input.name === undefined ? [] : [`${LABEL.name}=${input.name}`])] };
    const containers = await this.engine.json<Listed[]>("GET", "/containers/json", { query: { all: true, filters: JSON.stringify(filters) } });
    const views = containers
      .map((c) => view(c.Labels ?? {}, c.State, new Date(c.Created * 1_000)))
      .filter((v) => v.id !== undefined && (input.status === undefined || input.status.includes(v.status)))
      .sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const after = input.cursor === undefined ? views : views.filter((v) => String(v.id) > String(input.cursor));
    return after.slice(0, input.limit ?? after.length).map((sandbox) => ({ sandbox, cursor: String(sandbox.id) }));
  }

  async exec(sandboxId: string, command: string, _ownerId?: undefined, signal?: AbortSignal): Promise<AsyncIterable<unknown>> {
    await this.ensureRunning(sandboxId);
    const created = await this.engine.json<{ Id: string }>("POST", `/containers/${containerOf(sandboxId)}/exec`, {
      json: { AttachStdout: true, AttachStderr: true, Cmd: ["/bin/bash", "-c", command] },
    });
    const response = await this.engine.request("POST", `/exec/${created.Id}/start`, { json: { Detach: false, Tty: false }, ...(signal ? { signal } : {}) });
    return this.events(created.Id, response);
  }

  async upload(sandboxId: string, path: string, data: string | Uint8Array) {
    if (!path.startsWith("/")) throw new DockerError(400, `upload path must be absolute: ${path}`);
    await this.inspect(sandboxId);
    const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
    await this.engine.call("PUT", `/containers/${containerOf(sandboxId)}/archive`, { query: { path: "/" }, body: tarFile(path.slice(1), bytes), contentType: "application/x-tar" });
  }

  async download(sandboxId: string, path: string) {
    await this.inspect(sandboxId);
    const response = await this.engine.request("GET", `/containers/${containerOf(sandboxId)}/archive`, { query: { path } });
    const entry = firstTarEntry(new Uint8Array(await response.arrayBuffer()));
    if (entry.kind !== "file") throw new DockerError(400, `${path} is not a regular file`);
    return { data: entry.data, size: entry.data.byteLength };
  }

  async terminate(sandboxId: string) {
    await this.inspect(sandboxId);
    await this.engine.call("DELETE", `/containers/${containerOf(sandboxId)}`, { query: { force: true, v: true } });
  }

  async listGroups() {
    return [{ sandboxGroup: { id: DOCKER_GROUP, isDefault: true, concurrencyLimit: this.config.limit }, cursor: DOCKER_GROUP }];
  }

  readonly snapshots = {
    create: async (input: SnapshotCreateInput) => {
      void this.collectExpired();
      const found = await this.inspect(input.sandboxId);
      const id = `snp-${randomBytes(10).toString("hex")}`;
      const expiresAt = input.ttlSeconds > 0 ? this.now() + input.ttlSeconds * 1_000 : 0;
      const changes = [`LABEL ${LABEL.scope}=${this.config.scope}`, `LABEL ${LABEL.snapshot}=${id}`, `LABEL ${LABEL.expiresAt}=${expiresAt}`, `LABEL factory.snapshot-name=${JSON.stringify(input.name)}`];
      const params = new URLSearchParams({ container: found.Id, repo: SNAPSHOT_REPO, tag: id, pause: "true" });
      for (const change of changes) params.append("changes", change);
      await this.engine.call("POST", `/commit?${params}`);
      return this.snapshots.get({ sandboxGroupId: found.Config.Labels?.[LABEL.group] ?? DOCKER_GROUP, snapshotId: id });
    },
    get: async (input: SnapshotRef) => {
      const image = await this.imageInfo(imageOf(input.snapshotId));
      const labels = image?.Config?.Labels;
      if (!image || labels?.[LABEL.scope] !== this.config.scope || expired(labels, this.now())) throw notFound(`snapshot ${input.snapshotId}`);
      return { id: input.snapshotId, sandboxGroupId: DOCKER_GROUP, status: "available", sizeBytes: image.Size ?? null };
    },
    /** Untags the image; containers made from it keep its layers until they are removed. */
    delete: async (input: SnapshotRef) => {
      try {
        await this.engine.call("DELETE", `/images/${imageOf(input.snapshotId)}`, { query: { force: true } });
      } catch (error) {
        if (!(error instanceof DockerError && error.statusCode === 404)) throw error;
      }
    },
  };

  private async inspect(sandboxId: string): Promise<Inspect> {
    let found: Inspect;
    try {
      found = await this.engine.json<Inspect>("GET", `/containers/${containerOf(sandboxId)}/json`);
    } catch (error) {
      if (error instanceof DockerError && error.statusCode === 404) throw notFound(`sandbox ${sandboxId}`);
      throw error;
    }
    if (found.Config.Labels?.[LABEL.sandbox] !== sandboxId || found.Config.Labels[LABEL.scope] !== this.config.scope) throw notFound(`sandbox ${sandboxId}`);
    return found;
  }

  /** A suspended sandbox resumes on the next exec, as a hosted one does. */
  private async ensureRunning(sandboxId: string) {
    const { State } = await this.inspect(sandboxId);
    if (State.Status === "running" && !State.Paused) return;
    if (State.Paused || State.Status === "paused") return this.engine.call("POST", `/containers/${containerOf(sandboxId)}/unpause`);
    if (State.Status === "exited" || State.Status === "created") return this.engine.call("POST", `/containers/${containerOf(sandboxId)}/start`);
    throw new DockerError(409, `sandbox ${sandboxId} is ${State.Status}`, STATUS[State.Status] ?? "errored");
  }

  private async *events(execId: string, response: Response): AsyncIterable<unknown> {
    const decoders = { stdout: new TextDecoder(), stderr: new TextDecoder() };
    for await (const frame of demux(bodyChunks(response))) {
      const data = decoders[frame.stream].decode(frame.data, { stream: true });
      if (data) yield { type: "output", stream: frame.stream, data };
    }
    for (const stream of ["stdout", "stderr"] as const) {
      const rest = decoders[stream].decode();
      if (rest) yield { type: "output", stream, data: rest };
    }
    yield { type: "exit", exit_code: await this.exitCode(execId) };
  }

  /** The stream can close a moment before Docker records the exit; a process killed with its container has none. */
  private async exitCode(execId: string): Promise<number> {
    for (let tries = 0; tries < 20; tries++) {
      const exec = await this.engine.json<{ Running: boolean; ExitCode: number | null }>("GET", `/exec/${execId}/json`);
      if (!exec.Running) return exec.ExitCode ?? 137;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new DockerError(503, `exec ${execId} still running after its output closed`);
  }

  private async imageInfo(reference: string): Promise<ImageInspect | null> {
    try {
      return await this.engine.json<ImageInspect>("GET", `/images/${reference}/json`);
    } catch (error) {
      if (error instanceof DockerError && error.statusCode === 404) return null;
      throw error;
    }
  }

  private async pull(image: string) {
    const [fromImage, tag] = image.includes(":") ? [image.slice(0, image.lastIndexOf(":")), image.slice(image.lastIndexOf(":") + 1)] : [image, "latest"];
    const response = await this.engine.request("POST", "/images/create", { query: { fromImage, tag, ...(this.config.platform ? { platform: this.config.platform } : {}) } });
    const progress = await response.text();
    const failed = progress
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { error?: string })
      .find((line) => line.error);
    if (failed?.error) throw new DockerError(502, `pulling ${image} failed: ${failed.error}`);
  }

  /** Sandboxes past their lifetime and snapshots past their TTL are removed lazily, since Docker expires neither. */
  private async collectExpired() {
    const now = this.now();
    try {
      const containers = await this.engine.json<Listed[]>("GET", "/containers/json", { query: { all: true, filters: JSON.stringify({ label: [`${LABEL.scope}=${this.config.scope}`, LABEL.expiresAt] }) } });
      for (const c of containers) if (expired(c.Labels, now)) await this.engine.call("DELETE", `/containers/${c.Id}`, { query: { force: true, v: true } }).catch(() => {});
      const images = await this.engine.json<{ Id: string; RepoTags?: string[] | null; Labels?: Labels | null }[]>("GET", "/images/json", { query: { filters: JSON.stringify({ label: [`${LABEL.scope}=${this.config.scope}`, LABEL.snapshot] }) } });
      for (const image of images) if (expired(image.Labels, now)) for (const tag of image.RepoTags ?? []) await this.engine.call("DELETE", `/images/${tag}`, { query: { force: true } }).catch(() => {});
    } catch {
      // Collection is best effort; the next create tries again.
    }
  }
}

export const dockerSandboxApi = (env: Env, fetchFn: EngineFetch = engineFetch): DockerSandboxApi => new DockerSandboxApi(dockerSandboxConfig(env), fetchFn);
