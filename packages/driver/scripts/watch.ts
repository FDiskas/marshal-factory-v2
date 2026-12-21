import { watch } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildDriver } from "./build";

/** The bundle inlines @factory/core and @factory/events, so a change anywhere under packages/ can change it. */
const PACKAGES = fileURLToPath(new URL("../../", import.meta.url));
const SETTLE_MS = 200;

const isBundleSource = (file: string) => file.endsWith(".ts") && !file.endsWith(".test.ts") && !file.includes("node_modules");

let builds = Promise.resolve();
let settle: ReturnType<typeof setTimeout> | undefined;

async function rebuild(file: string): Promise<void> {
  try {
    console.log(`driver bundle ${await buildDriver()} rebuilt after ${file} changed`);
  } catch (error) {
    console.error(error);
  }
}

watch(PACKAGES, { recursive: true }, (_event, file) => {
  if (!file || !isBundleSource(file)) return;
  clearTimeout(settle);
  settle = setTimeout(() => {
    builds = builds.then(() => rebuild(file));
  }, SETTLE_MS);
});
console.log(`watching ${PACKAGES} to rebuild the driver bundle`);
