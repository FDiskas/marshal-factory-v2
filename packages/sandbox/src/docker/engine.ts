import { readFileSync } from "node:fs";
import { join } from "node:path";
import { nodeFetch } from "./node-fetch";

type Env = Record<string, string | undefined>;

/** Where the Docker Engine API is: a unix socket, or TCP with optional TLS, as the docker CLI reads DOCKER_HOST. */
export type DockerEndpoint = { kind: "unix"; socket: string } | { kind: "tcp"; baseUrl: string; tls: { ca: string; cert: string; key: string } | null };

export function dockerEndpoint(env: Env): DockerEndpoint {
  const host = env.DOCKER_HOST || "unix:///var/run/docker.sock";
  if (host.startsWith("unix://")) return { kind: "unix", socket: host.slice("unix://".length) };
  if (!host.startsWith("tcp://")) throw new Error(`DOCKER_HOST must be unix:// or tcp://, not ${host}`);
  const verify = env.DOCKER_TLS_VERIFY !== undefined && env.DOCKER_TLS_VERIFY !== "" && env.DOCKER_TLS_VERIFY !== "0";
  const address = host.slice("tcp://".length);
  if (!verify) return { kind: "tcp", baseUrl: `http://${address}`, tls: null };
  const certs = env.DOCKER_CERT_PATH;
  if (!certs) throw new Error("DOCKER_TLS_VERIFY needs DOCKER_CERT_PATH, the directory holding ca.pem, cert.pem and key.pem");
  const read = (file: string) => readFileSync(join(certs, file), "utf8");
  return { kind: "tcp", baseUrl: `https://${address}`, tls: { ca: read("ca.pem"), cert: read("cert.pem"), key: read("key.pem") } };
}

/** A failed Engine API call. `statusCode` is what SandboxClient retries on and reads. */
export class DockerError extends Error {
  override readonly name = "DockerError";
  constructor(
    readonly statusCode: number,
    message: string,
    readonly sandboxStatus?: string,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | boolean | undefined>;

export interface DockerRequest {
  query?: Query;
  json?: unknown;
  body?: Uint8Array<ArrayBuffer>;
  contentType?: string;
  signal?: AbortSignal;
}

/** Bun's fetch reaches a unix socket and takes client certificates; the DOM RequestInit type lacks both. */
export type EngineRequestInit = RequestInit & { unix?: string; tls?: { ca: string; cert: string; key: string } };

export type EngineFetch = (url: string, init?: EngineRequestInit) => Promise<Response>;

/** Bun's fetch honours `unix` and `tls`; under Node (the dashboard) the Engine API goes through node:http instead. */
export const engineFetch: EngineFetch = "Bun" in globalThis ? fetch : nodeFetch;

export class DockerEngine {
  constructor(
    private readonly endpoint: DockerEndpoint,
    private readonly fetchFn: EngineFetch = engineFetch,
  ) {}

  /** Answers the response of a 2xx call; any other status throws a DockerError with Docker's message. */
  async request(method: string, path: string, req: DockerRequest = {}): Promise<Response> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query ?? {})) if (value !== undefined) params.set(key, String(value));
    const search = params.size > 0 ? `?${params}` : "";
    const base = this.endpoint.kind === "unix" ? "http://docker" : this.endpoint.baseUrl;
    const headers: Record<string, string> = {};
    let body: string | Uint8Array<ArrayBuffer> | undefined;
    if (req.json !== undefined) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(req.json);
    } else if (req.body) {
      headers["content-type"] = req.contentType ?? "application/octet-stream";
      body = req.body;
    }
    const init: EngineRequestInit = { method, headers, ...(body === undefined ? {} : { body }), ...(req.signal ? { signal: req.signal } : {}) };
    if (this.endpoint.kind === "unix") init.unix = this.endpoint.socket;
    else if (this.endpoint.tls) init.tls = this.endpoint.tls;
    const response = await this.fetchFn(`${base}${path}${search}`, init);
    if (response.ok) return response;
    const text = await response.text();
    let detail = text;
    try {
      detail = (JSON.parse(text) as { message?: string }).message ?? text;
    } catch {
      // Docker answers some errors as plain text.
    }
    throw new DockerError(response.status, `${method} ${path} returned ${response.status}: ${detail.trim()}`);
  }

  async json<T>(method: string, path: string, req: DockerRequest = {}): Promise<T> {
    return (await (await this.request(method, path, req)).json()) as T;
  }

  /** For calls whose answer has no body worth reading, such as start or delete. */
  async call(method: string, path: string, req: DockerRequest = {}): Promise<void> {
    await (await this.request(method, path, req)).arrayBuffer();
  }
}

export type Frame = { stream: "stdout" | "stderr"; data: Uint8Array };

/**
 * Splits Docker's multiplexed stream (no TTY) into its frames: an 8-byte header of stream type and big-endian length,
 * then the payload. A frame can arrive split across chunks, so the bytes left over wait for the next chunk.
 */
export async function* demux(chunks: AsyncIterable<Uint8Array>): AsyncIterable<Frame> {
  let pending = new Uint8Array(0);
  for await (const chunk of chunks) {
    const joined = new Uint8Array(pending.length + chunk.length);
    joined.set(pending, 0);
    joined.set(chunk, pending.length);
    let offset = 0;
    while (joined.length - offset >= 8) {
      const type = joined[offset];
      const size = new DataView(joined.buffer, joined.byteOffset + offset + 4, 4).getUint32(0);
      if (joined.length - offset - 8 < size) break;
      const data = joined.slice(offset + 8, offset + 8 + size);
      offset += 8 + size;
      if (type === 1 || type === 2) yield { stream: type === 1 ? "stdout" : "stderr", data };
    }
    pending = joined.slice(offset);
  }
}

export async function* bodyChunks(response: Response): AsyncIterable<Uint8Array> {
  if (!response.body) return;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}
