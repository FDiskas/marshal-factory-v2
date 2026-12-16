import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { FACTORY_PLUGIN, PSTACK_PLUGIN, PSTACK_SKILLS } from "./harness";

const BASE_SH = fileURLToPath(new URL("../../../sandbox/provision/base.sh", import.meta.url));
const fromBaseSh = (expression: string) => spawnSync("bash", ["-c", `source "$1"; printf '%s\\n' ${expression}`, "harness-test", BASE_SH], { encoding: "utf8" }).stdout.trim().split("\n");

test("Claude's skill filter names exactly the skills base.sh links for the other harnesses, from the plugins base.sh installs", () => {
  expect<readonly string[]>(PSTACK_SKILLS).toEqual(fromBaseSh('"${PSTACK_SKILLS[@]}"'));
  expect([PSTACK_PLUGIN, FACTORY_PLUGIN]).toEqual(fromBaseSh('"$PSTACK_PLUGIN" "$FACTORY_PLUGIN"'));
});
