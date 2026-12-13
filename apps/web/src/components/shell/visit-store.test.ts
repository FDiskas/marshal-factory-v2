import { describe, expect, test } from "bun:test";
import { AWAY_MS, type Visit, VISITS_KEY } from "./away";
import { type Tab, visitStore } from "./visit-store";

const NOW = new Date("2026-12-14T15:00:00Z").getTime();
const HOUR = 3_600_000;

function fakeTab() {
  const items = new Map<string, string>();
  let on: Parameters<Tab["listen"]>[0] | null = null;
  let visible = true;
  const tab: Tab = {
    storage: { getItem: (key) => items.get(key) ?? null, setItem: (key, value) => void items.set(key, value) },
    visible: () => visible,
    listen: (handlers) => {
      on = handlers;
    },
  };
  return {
    tab,
    items,
    hide: () => {
      visible = false;
      on?.visibility();
    },
    show: () => {
      visible = true;
      on?.visibility();
    },
    otherTabWrote: (value: string) => on?.storage(VISITS_KEY, value),
  };
}

const visit = (at: number, needsYou = 0): Visit => ({ at, needsYou, openPrs: 0, jobs: {} });

describe("visitStore", () => {
  test("a remount long into a visit keeps the visit's baseline", () => {
    const fake = fakeTab();
    fake.items.set(VISITS_KEY, JSON.stringify({ baseline: visit(NOW - 9 * HOUR), left: visit(NOW - 5 * HOUR) }));
    let clock = NOW;
    const store = visitStore(fake.tab);
    const release = store.provide(() => visit(clock));
    expect(store.current()?.baseline).toEqual(visit(NOW - 5 * HOUR));

    clock = NOW + 2 * HOUR;
    release();
    store.provide(() => visit(clock));
    store.provide(() => visit(clock));
    expect(store.current()?.baseline).toEqual(visit(NOW - 5 * HOUR));
  });

  test("coming back into sight after the away window opens a new visit from when the tab left", () => {
    const fake = fakeTab();
    let clock = NOW;
    const store = visitStore(fake.tab);
    store.provide(() => visit(clock));
    fake.hide();
    clock = NOW + AWAY_MS - 1;
    fake.show();
    expect(store.current()?.baseline).toEqual(visit(NOW));

    fake.hide();
    clock += AWAY_MS;
    fake.show();
    expect(store.current()?.baseline).toEqual(visit(NOW + AWAY_MS - 1));
  });

  test("mark seen reaches every subscriber, and a mark seen in another tab does too", () => {
    const fake = fakeTab();
    fake.items.set(VISITS_KEY, JSON.stringify({ baseline: visit(NOW - 9 * HOUR), left: visit(NOW - 5 * HOUR) }));
    const store = visitStore(fake.tab);
    let clock = NOW;
    store.provide(() => visit(clock, 2));
    const seen: (Visit | undefined)[] = [];
    store.subscribe(() => seen.push(store.current()?.baseline));
    store.subscribe(() => seen.push(store.current()?.baseline));

    store.markSeen();
    expect(seen).toEqual([visit(NOW, 2), visit(NOW, 2)]);
    expect(JSON.parse(fake.items.get(VISITS_KEY) ?? "null").baseline).toEqual(visit(NOW, 2));

    clock = NOW + HOUR;
    fake.otherTabWrote(JSON.stringify({ baseline: visit(clock), left: visit(clock) }));
    expect(store.current()?.baseline).toEqual(visit(clock));
  });
});
