import { AWAY_MS, baselineFor, type Visit, Visits, VISITS_KEY } from "./away";

/** The browser surface the store needs, so tests can drive visibility, unload and other tabs. */
export interface Tab {
  storage: Pick<Storage, "getItem" | "setItem">;
  visible: () => boolean;
  listen: (on: { visibility: () => void; hide: () => void; storage: (key: string | null, value: string | null) => void }) => void;
}

function parse(raw: string | null): Visits | null {
  try {
    const parsed = raw === null ? null : Visits.safeParse(JSON.parse(raw));
    return parsed?.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * One tab's visit state, shared by every mounted digest. The visit opens once per tab and reopens only when the
 * tab comes back into sight after AWAY_MS, so a remount never moves the baseline.
 */
export function visitStore(tab: Tab) {
  let visits: Visits | null = null;
  let started = false;
  const listeners = new Set<() => void>();
  const boards = new Set<() => Visit>();

  const read = () => {
    try {
      return parse(tab.storage.getItem(VISITS_KEY));
    } catch {
      return null;
    }
  };
  const publish = (next: Visits | null) => {
    visits = next;
    for (const listener of listeners) listener();
  };
  const save = (next: Visits) => {
    try {
      tab.storage.setItem(VISITS_KEY, JSON.stringify(next));
    } catch {}
    publish(next);
  };
  const board = () => boards.values().next().value?.() ?? null;
  const open = (now: Visit) => save(baselineFor(read(), now));
  const leave = (now: Visit) => {
    const stored = read();
    if (stored) save({ ...stored, left: now });
  };

  function start(now: Visit) {
    started = true;
    open(now);
    tab.listen({
      visibility: () => {
        const now = board();
        if (now === null) return;
        if (!tab.visible()) return leave(now);
        const stored = read();
        if (!stored || now.at - stored.left.at >= AWAY_MS) open(now);
      },
      hide: () => {
        const now = board();
        if (now) leave(now);
      },
      storage: (key, value) => {
        if (key === VISITS_KEY) publish(parse(value));
      },
    });
  }

  return {
    current: () => visits,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    /** Registers a mounted digest's view of the board; the first one opens the tab's visit. */
    provide(source: () => Visit) {
      boards.add(source);
      if (!started) start(source());
      return () => {
        boards.delete(source);
      };
    },
    markSeen() {
      const now = board();
      if (now) save({ baseline: now, left: now });
    },
  };
}

export type VisitStore = ReturnType<typeof visitStore>;
