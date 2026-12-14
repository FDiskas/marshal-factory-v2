import { expect, test } from "bun:test";
import { dayPartAt, placeholderRange, STARTERS, setupNudge } from "./home-model";

test("every starter has a bracketed placeholder for the composer to select", () => {
  for (const starter of STARTERS) {
    const range = placeholderRange(starter.text);
    expect(range, starter.label).not.toBeNull();
    expect(starter.text.slice(range![0], range![1])).toMatch(/^\[.+\]$/);
  }
  expect(placeholderRange("no brackets")).toBeNull();
});

test("dayPartAt splits the day at 5, 12 and 18, and calls the small hours night", () => {
  expect([0, 4, 5, 11, 12, 17, 18, 23].map(dayPartAt)).toEqual(["night", "night", "morning", "morning", "afternoon", "afternoon", "evening", "evening"]);
});

test("setupNudge names the first required step left, counts only required steps, and stays quiet when only the first job is left", async () => {
  const { setupChecklist } = await import("@factory/core");
  const fresh = { passkey: true, gitHubApp: false, webhookSecret: false, providerConnected: false, serverKey: false, baseSnapshot: "not_started", enabledRepo: false, anyJob: false, linearConnected: false, slack: "none" } as const;
  expect(setupNudge(setupChecklist(fresh))).toEqual({ title: "Create the GitHub App", href: "/setup/github-app", done: 2, total: 8 });
  const onlyFirstJob = { ...fresh, gitHubApp: true, webhookSecret: true, providerConnected: true, baseSnapshot: "ready", enabledRepo: true } as const;
  expect(setupNudge(setupChecklist(onlyFirstJob)), "Home is where the first job is filed").toBeNull();
  expect(setupNudge(setupChecklist({ ...onlyFirstJob, anyJob: true })), "optional steps never nudge").toBeNull();
  expect(setupNudge([])).toBeNull();
});
