import { type IncomingMessage, request as httpRequest, type OutgoingHttpHeaders } from "node:http";
import { request as httpsRequest } from "node:https";
import { Readable } from "node:stream";
import type { EngineFetch, EngineRequestInit } from "./engine";

/** The statuses a Response must be built with a null body. */
const NULL_BODY_STATUSES = [101, 103, 204, 205, 304];

/**
 * Reaches the Engine API through node:http. Node's own fetch ignores `unix` and `tls`, and the dashboard runs under
 * Node (`next start`), so there a plain fetch to http://docker fails to resolve the host.
 */
export const nodeFetch: EngineFetch = (input, init = {}) => {
  const url = new URL(input);
  const send = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise<Response>((resolve, reject) => {
    const request = send(url, { ...requestOptions(init), ...init.tls }, (response) => resolve(toResponse(response)));
    request.on("error", reject);
    request.end(init.body);
  });
};

function requestOptions(init: EngineRequestInit) {
  return {
    method: init.method ?? "GET",
    headers: init.headers as OutgoingHttpHeaders | undefined,
    ...(init.unix ? { socketPath: init.unix } : {}),
    ...(init.signal ? { signal: init.signal } : {}),
  };
}

function toResponse(response: IncomingMessage): Response {
  const status = response.statusCode ?? 502;
  const headers = new Headers();
  for (const [name, value] of Object.entries(response.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
  const init = { status, statusText: response.statusMessage ?? "", headers };
  if (NULL_BODY_STATUSES.includes(status)) {
    response.resume();
    return new Response(null, init);
  }
  return new Response(Readable.toWeb(response) as unknown as ReadableStream<Uint8Array>, init);
}
