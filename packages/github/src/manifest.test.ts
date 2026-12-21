import { expect, test } from "bun:test";
import { missingPermissions, REQUIRED_APP_CONFIG } from "./config";
import { appManifest, installUrl, reachableFromGitHub } from "./manifest";

test("the manifest asks for exactly the permissions the factory uses and subscribes its webhook to the eight events", () => {
  const manifest = appManifest("https://factory.example.com/some/path", "a1b2c3");

  expect(manifest).toEqual({
    name: "Marshal Factory a1b2c3",
    url: "https://factory.example.com",
    redirect_url: "https://factory.example.com/setup/github-app/callback",
    setup_url: "https://factory.example.com/setup/github-app",
    setup_on_update: true,
    public: false,
    default_permissions: { contents: "write", pull_requests: "write", metadata: "read", checks: "read", statuses: "read", actions: "read", issues: "write" },
    default_events: ["check_run", "check_suite", "status", "pull_request", "pull_request_review", "push", "issues", "issue_comment"],
    hook_attributes: { url: "https://factory.example.com/api/github/webhook", active: true },
  });
});

test("the manifest's permissions and events equal REQUIRED_APP_CONFIG", () => {
  const manifest = appManifest("https://factory.example.com", "a1b2c3");
  expect({ permissions: manifest.default_permissions, events: manifest.default_events }).toEqual(REQUIRED_APP_CONFIG);
});

test("a factory GitHub cannot reach gets an App with no webhook and no events, which GitHub would refuse", () => {
  const manifest = appManifest("http://localhost:3000", "a1b2c3");

  expect(manifest).not.toHaveProperty("hook_attributes");
  expect(manifest).not.toHaveProperty("default_events");
  expect(manifest.default_permissions).toEqual(REQUIRED_APP_CONFIG.permissions);
});

test.each([
  "http://localhost:3000",
  "http://factory.localhost",
  "http://127.0.0.1:3000",
  "http://10.0.0.5",
  "http://172.20.1.1",
  "http://192.168.1.10:3000",
  "http://169.254.1.1",
  "http://[::1]:3000",
  "http://[fd00::1]",
  "http://web:3000",
  "http://factory.local",
  "http://factory.internal",
])("GitHub cannot reach %s", (url) => {
  expect(reachableFromGitHub(url)).toBe(false);
});

test.each(["https://factory.example.com", "https://172.32.0.1", "https://8.8.8.8", "https://[2001:db8::1]", "https://abc.ngrok-free.app"])("GitHub can reach %s", (url) => {
  expect(reachableFromGitHub(url)).toBe(true);
});

test("the install link goes to the App's own installation page", () => {
  expect(installUrl("marshal-factory-a1b2c3")).toBe("https://github.com/apps/marshal-factory-a1b2c3/installations/new");
});

test("the checklist names what an installation that predates statuses and Actions still lacks, and nothing once it approved", () => {
  expect(missingPermissions({ contents: "write", pull_requests: "write", metadata: "read", checks: "read" })).toEqual(["statuses", "actions", "issues"]);
  expect(missingPermissions({ contents: "write", pull_requests: "write", metadata: "read", checks: "read", statuses: "read", actions: "read" }), "an installation from before issues").toEqual(["issues"]);
  expect(missingPermissions({ contents: "read", pull_requests: "write", metadata: "read", checks: "write", statuses: "read", actions: "read", issues: "read" }), "write covers read, read does not cover write").toEqual(["contents", "issues"]);
  expect(missingPermissions(REQUIRED_APP_CONFIG.permissions)).toEqual([]);
});
