import { expect, test } from "bun:test";
import { ownerOnlyArea } from "./not-found-copy";

test("a member's 404 names the owner-only area a path lies in, and nothing for Account or any other path", () => {
  expect(ownerOnlyArea("/settings")).toBe("Settings");
  expect(ownerOnlyArea("/settings/members")).toBe("Settings");
  expect(ownerOnlyArea("/repos")).toBe("Repositories");
  expect(ownerOnlyArea("/setup/github-app")).toBe("Setup");
  expect(ownerOnlyArea("/settings/account")).toBeNull();
  expect(ownerOnlyArea("/settingsx")).toBeNull();
  expect(ownerOnlyArea("/jobs/bogus")).toBeNull();
});
