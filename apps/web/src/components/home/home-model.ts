export type StarterIcon = "bug" | "test" | "feature" | "upgrade";

/** Starting points for the composer. Each fills the task box; the reader replaces the bracketed part. */
export const STARTERS: readonly { label: string; icon: StarterIcon; text: string }[] = [
  { label: "Fix a bug", icon: "bug", text: "Fix [what is broken]. Find the cause first, keep the change small, and add a test that fails without the fix." },
  { label: "Add tests", icon: "test", text: "Add tests for [module or behaviour], covering the edge cases. Do not change the code under test." },
  { label: "Build a feature", icon: "feature", text: "Add [the feature]. It should [what the user sees]. Keep it behind the existing patterns of this repo." },
  { label: "Upgrade a dependency", icon: "upgrade", text: "Upgrade [package] to its latest version, fix what breaks, and note any behaviour change in the PR." },
];

/** The first bracketed placeholder in a starter, so the composer can select it for the reader to type over. */
export function placeholderRange(text: string): [number, number] | null {
  const start = text.indexOf("[");
  const end = text.indexOf("]", start);
  return start === -1 || end === -1 ? null : [start, end + 1];
}

export type DayPart = "night" | "morning" | "afternoon" | "evening";

export function dayPartAt(hour: number): DayPart {
  if (hour < 5) return "night";
  if (hour < 12) return "morning";
  if (hour < 18) return "afternoon";
  return "evening";
}

/** "12s", "4m", "3h", "2d": one unit, for a dense row. */
export function shortAge(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}
