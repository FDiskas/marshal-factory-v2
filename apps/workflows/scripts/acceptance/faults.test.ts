import { describe, expect, test } from "bun:test";
import { type SandboxApi, SandboxClient } from "@factory/sandbox";
import { FAKE_DEFAULT_GROUP, FakeSandboxApi } from "@factory/testing";
import { liveFaults, localFaults, type RunControl } from "./faults";

function fakeDocker(restart = 204) {
  const requests: { method: string; url: string }[] = [];
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({ method: init?.method ?? "GET", url: String(input) });
    return new Response(null, { status: restart });
  }) as typeof fetch;
  return { fetchFn, requests };
}

function fakeRuns(attempts = 3) {
  const cancelled: string[] = [];
  const runs: RunControl = { cancelTaskRun: async (id) => void cancelled.push(id), getTaskRun: async () => ({ attempts, status: "canceled" }) };
  return { runs, cancelled };
}

const noSandboxes = () => Promise.reject(new Error("no sandbox call expected"));
const DOCKER = { DOCKER_HOST: "tcp://docker.internal:2375" };

describe("liveFaults", () => {
  test("restartWeb restarts the dashboard's container on the Docker host", async () => {
    const { fetchFn, requests } = fakeDocker();
    await liveFaults({ env: { ...DOCKER, ACCEPTANCE_WEB_CONTAINER: "factory-web-1" }, runs: fakeRuns().runs, sandboxes: noSandboxes, fetchFn }).restartWeb();
    expect(requests).toEqual([{ method: "POST", url: "http://docker.internal:2375/containers/factory-web-1/restart" }]);
  });

  test("restartWeb refuses without a container to restart, and throws when Docker refuses", async () => {
    const { fetchFn, requests } = fakeDocker();
    await expect(liveFaults({ env: DOCKER, runs: fakeRuns().runs, sandboxes: noSandboxes, fetchFn }).restartWeb()).rejects.toThrow("needs ACCEPTANCE_WEB_CONTAINER");
    expect(requests).toEqual([]);
    const refusing = fakeDocker(404);
    await expect(liveFaults({ env: { ...DOCKER, ACCEPTANCE_WEB_CONTAINER: "gone" }, runs: fakeRuns().runs, sandboxes: noSandboxes, fetchFn: refusing.fetchFn }).restartWeb()).rejects.toThrow("returned 404");
  });

  test("cancelRun cancels the named run and runAttempts counts its attempts", async () => {
    const { runs, cancelled } = fakeRuns(2);
    const faults = liveFaults({ env: DOCKER, runs, sandboxes: noSandboxes, fetchFn: fakeDocker().fetchFn });
    await faults.cancelRun("trn-1");
    expect(cancelled).toEqual(["trn-1"]);
    expect(await faults.runAttempts("trn-1")).toBe(2);
    expect(await faults.runStatus("trn-1")).toBe("canceled");
  });

  test("terminateSandbox ends the sandbox and sandboxStatus reads it back", async () => {
    const api = new FakeSandboxApi();
    const created = (await api.create({ sandboxGroupId: FAKE_DEFAULT_GROUP, name: "factory-turn" })) as { id: string };
    const client = new SandboxClient(api as unknown as SandboxApi);
    const faults = liveFaults({ env: DOCKER, runs: fakeRuns().runs, sandboxes: async () => client, fetchFn: fakeDocker().fetchFn });
    expect(await faults.sandboxStatus(created.id)).toBe("running");
    await faults.terminateSandbox(created.id);
    expect(await faults.sandboxStatus(created.id)).toBe("terminated");
    await expect(faults.terminateSandbox("not-a-sandbox")).rejects.toThrow("expected sbx-");
  });
});

describe("localFaults", () => {
  test("reaches the local queue and refuses what only a deployed factory has", async () => {
    const { runs, cancelled } = fakeRuns(1);
    const faults = localFaults(runs);
    await faults.cancelRun("trn-local");
    expect(cancelled).toEqual(["trn-local"]);
    expect(await faults.runAttempts("trn-local")).toBe(1);
    for (const refused of [faults.restartWeb(), faults.terminateSandbox("sbx-1"), faults.sandboxStatus("sbx-1")]) await expect(refused).rejects.toThrow("needs a live run");
  });
});
