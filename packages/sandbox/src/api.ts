export const SANDBOX_STATUSES = ["creating", "running", "suspending", "suspended", "resuming", "errored", "terminated"] as const;
export type SandboxStatus = (typeof SANDBOX_STATUSES)[number];

export type ApiNetworkPolicy = { type: "allow-all" } | { type: "deny-all" } | { type: "allow-list"; rules: { domain: string }[] };

export interface SandboxCreateInput {
  name?: string;
  sandboxGroupId: string;
  /** Without it the sandbox starts from the backend's base image. */
  snapshotId?: string;
  networkPolicy: ApiNetworkPolicy;
  env?: Record<string, string>;
  idleTimeoutSeconds?: number;
  timeoutSeconds?: number;
}

export interface SnapshotCreateInput {
  sandboxId: string;
  kind: "filesystem";
  name: string;
  /** 0 keeps the snapshot until it is deleted. */
  ttlSeconds: number;
}

export interface SnapshotRef {
  sandboxGroupId: string;
  snapshotId: string;
}

/**
 * The sandbox backend. Its answers are parsed by SandboxClient, so they are `unknown` here. An error carries the HTTP-like
 * `statusCode` the client retries and reads: 404 for a sandbox or snapshot that is gone, 409 for one that has ended.
 */
export interface SandboxApi {
  create(input: SandboxCreateInput): Promise<unknown>;
  get(sandboxId: string): Promise<unknown>;
  list(input: { status?: SandboxStatus[]; name?: string; limit?: number; cursor?: string }): Promise<unknown>;
  /** An aborted exec leaves its command running, as a dropped connection would. */
  exec(sandboxId: string, command: string, ownerId?: undefined, signal?: AbortSignal): Promise<AsyncIterable<unknown>>;
  upload(sandboxId: string, path: string, data: string | Uint8Array): Promise<void>;
  download(sandboxId: string, path: string): Promise<unknown>;
  terminate(sandboxId: string): Promise<void>;
  listGroups(input: { limit?: number }): Promise<unknown>;
  snapshots: {
    create(input: SnapshotCreateInput): Promise<unknown>;
    get(input: SnapshotRef): Promise<unknown>;
    /** A snapshot already deleted or expired answers as deleted; sandboxes created from it keep running. */
    delete(input: SnapshotRef): Promise<void>;
  };
}

export function statusOf(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return undefined;
  return typeof error.statusCode === "number" ? error.statusCode : undefined;
}

/** An exec on a sandbox that has ended answers 409 with the sandbox's status, not a 404. */
export function hasEnded(error: unknown): boolean {
  const status = statusOf(error);
  if (status === 404 || status === 410) return true;
  const ended = typeof error === "object" && error !== null && "sandboxStatus" in error ? error.sandboxStatus : undefined;
  return ended === "terminated" || ended === "errored";
}
