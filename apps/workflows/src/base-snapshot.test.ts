import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runBuildBaseSnapshot } from "./base-snapshot";

test("the task fails fast, naming the missing variable, before it calls anything", async () => {
  await expect(runBuildBaseSnapshot("trn-test", {})).rejects.toThrow("buildBaseSnapshot needs DATABASE_URL in the environment");
});

test("the base snapshot pins the same Bun as the services' image and the repo's package manager", () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const sandboxBun = read("../../../packages/sandbox/provision/base.sh").match(/^BUN_VERSION=(\S+)$/m)?.[1] ?? "unpinned";
  const imageBun = read("../../../Dockerfile").match(/^ARG BUN_VERSION=(\S+)$/m)?.[1];
  const packageBun = (JSON.parse(read("../../../package.json")) as { packageManager: string }).packageManager.replace("bun@", "");
  expect(sandboxBun).toMatch(/^\d+\.\d+\.\d+$/);
  expect(imageBun).toBe(sandboxBun);
  expect(packageBun).toBe(sandboxBun);
});
