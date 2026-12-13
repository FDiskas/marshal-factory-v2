import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localLensSandbox, localSandboxRoot } from "./local-sandbox";

const root = mkdtempSync(join(tmpdir(), "lens-local-"));
mkdirSync(join(root, "sandboxes"));
writeFileSync(join(root, "sandboxes", "sbx-0a1b.json"), JSON.stringify({ env: { GREETING: "from the entry" }, name: null }));

const collect = async (events: AsyncIterable<unknown>) => {
  const out: unknown[] = [];
  for await (const event of events) out.push(event);
  return out;
};

describe("the local Lens sandbox", () => {
  test("runs the command in the root with the entry's env and ends with its exit code", async () => {
    const events = await collect(await localLensSandbox(root).exec("sbx-0a1b", 'echo "$GREETING in $(basename "$PWD")"; echo oops >&2; exit 3'));
    expect(events).toEqual([
      { type: "output", stream: "stdout", data: `from the entry in ${root.split("/").at(-1)}\n` },
      { type: "output", stream: "stderr", data: "oops\n" },
      { type: "exit", exit_code: 3 },
    ]);
  });

  test("a sandbox with no entry, or an id that is not a sandbox id, answers 404 without running anything", async () => {
    const api = localLensSandbox(root);
    await expect(api.exec("sbx-ffff", "touch ran")).rejects.toMatchObject({ statusCode: 404 });
    await expect(api.exec("../sandboxes/sbx-0a1b", "touch ran")).rejects.toMatchObject({ statusCode: 404 });
  });

  test("an aborted read stops the command and rejects", async () => {
    const abort = new AbortController();
    const running = localLensSandbox(root).exec("sbx-0a1b", "sleep 5", undefined, abort.signal);
    abort.abort();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
  });

  test("the root defaults to the local workflow server's own default", () => {
    expect(localSandboxRoot({ FACTORY_LOCAL_SANDBOX_ROOT: "/x" })).toBe("/x");
    expect(localSandboxRoot({ FACTORY_LOCAL_SANDBOX_ROOT: "" })).toBe(join(tmpdir(), "factory-local-sandboxes"));
  });
});
