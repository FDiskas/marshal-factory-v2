import { describe, expect, test } from "bun:test";
import { activeHref, NAV, navFor } from "./nav";

const hrefs = (groups: ReturnType<typeof navFor>) => groups.flatMap((group) => group.items.map((item) => item.href));

describe("navFor", () => {
  test("the owner sees every item", () => {
    expect(hrefs(navFor("owner"))).toEqual(NAV.flatMap((group) => group.items.map((item) => item.href)));
  });

  test("a member sees no owner-only item", () => {
    expect(hrefs(navFor("member"))).toEqual(["/", "/inbox", "/jobs", "/activity", "/spend", "/health"]);
    expect(navFor("member").map((group) => group.label)).toEqual(["Work", "Insight"]);
  });
});

describe("activeHref", () => {
  const owner = navFor("owner");

  test.each([
    ["/", "/"],
    ["/inbox", "/inbox"],
    ["/jobs", "/jobs"],
    ["/jobs/job_123", "/jobs"],
    ["/setup", "/setup"],
    ["/setup/linear", "/setup"],
    ["/setup/github-app", "/setup/github-app"],
  ])("%s lights %s", (pathname, href) => {
    expect(activeHref(owner, pathname)).toBe(href);
  });

  test("Home lights only on /, and a path with a shared prefix lights nothing", () => {
    expect(activeHref(owner, "/account")).toBeNull();
    expect(activeHref(owner, "/jobsx")).toBeNull();
  });

  test("a member on an owner page lights nothing", () => {
    expect(activeHref(navFor("member"), "/settings")).toBeNull();
  });
});
