import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { JobId, RepoFullName } from "@factory/core";
import { afterAll, expect, test } from "bun:test";

GlobalRegistrator.register();
const { rememberedRow, rememberRow, targetOf } = await import("./activity-list");
type Entry = Parameters<typeof targetOf>[0];

afterAll(() => GlobalRegistrator.unregister());

test("the opened row lives on its own history entry: Back to it restores the row, a fresh visit starts at the top", () => {
  window.history.replaceState({ __next: "tree" }, "", "/activity");
  expect(rememberedRow()).toBeNull();
  rememberRow("42");
  expect(window.history.state, "Next's own keys stay").toMatchObject({ __next: "tree", activityRow: "42" });
  expect(rememberedRow()).toBe("42");
  window.history.pushState({ __next: "job" }, "", "/jobs/x");
  window.history.pushState({ __next: "tree" }, "", "/activity");
  expect(rememberedRow(), "a later visit is a new entry with no mark").toBeNull();
});

test("Enter opens an entry's page only when the viewer's role can open it", () => {
  const entry = (subject: Entry["subject"]) => ({ subject }) as Entry;
  const job = entry({ kind: "job", job: JobId.parse("dashboard:abc"), title: "Fix it" });
  const repo = entry({ kind: "repo", repo: RepoFullName.parse("acme/web") });
  const member = entry({ kind: "member", login: "hubot" });
  const settings = entry({ kind: "settings" });
  const source = entry({ kind: "source", source: "slack" });
  const account = entry({ kind: "account" });
  expect([job, repo, member, settings, source, account].map((e) => targetOf(e, "owner"))).toEqual(["/jobs/dashboard%3Aabc", "/repos", "/settings/members", "/settings", "/setup/slack", "/settings/account"]);
  expect([job, repo, member, settings, source, account].map((e) => targetOf(e, "member")), "a member gets no target on owner-only pages").toEqual(["/jobs/dashboard%3Aabc", null, null, null, null, "/settings/account"]);
});
