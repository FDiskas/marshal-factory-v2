export type Platform = "mac" | "other";

/** A key token. `mod` is ⌘ on a Mac and Ctrl elsewhere. */
export type KeyToken = "mod" | "shift" | "enter" | "esc" | "up" | "down" | "j" | "k" | "c" | "v" | "s" | "n" | "r" | "/" | "?" | "[";

export interface Shortcut {
  label: string;
  keys: readonly KeyToken[];
  /** Another key that does the same, shown on the same row. */
  or?: readonly KeyToken[];
}

export interface ShortcutGroup {
  title: string;
  shortcuts: readonly Shortcut[];
}

/** Every shortcut the dashboard handles today. Add a row in the same change that adds a key handler. */
export const SHORTCUTS: readonly ShortcutGroup[] = [
  {
    title: "Anywhere",
    shortcuts: [
      { label: "Search and run commands", keys: ["mod", "k"] },
      { label: "Show keyboard shortcuts", keys: ["?"] },
      { label: "Collapse or expand the sidebar", keys: ["["] },
      { label: "Close a dialog or menu", keys: ["esc"] },
    ],
  },
  {
    title: "Command palette",
    shortcuts: [
      { label: "Move through results", keys: ["up", "down"] },
      { label: "Open the result", keys: ["enter"] },
    ],
  },
  {
    title: "Home",
    shortcuts: [
      { label: "Focus the task box", keys: ["/"], or: ["c"] },
      { label: "Start the job", keys: ["enter"] },
      { label: "New line in the task", keys: ["shift", "enter"] },
    ],
  },
  {
    title: "Inbox",
    shortcuts: [
      { label: "Next item", keys: ["j"] },
      { label: "Previous item", keys: ["k"] },
      { label: "Expand the item, again to open the job", keys: ["enter"] },
      { label: "Collapse the item", keys: ["esc"] },
    ],
  },
  {
    title: "Job · Diff",
    shortcuts: [
      { label: "Next file", keys: ["j"] },
      { label: "Previous file", keys: ["k"] },
      { label: "Mark the file viewed", keys: ["v"] },
      { label: "Split or unified view", keys: ["s"] },
      { label: "Comment on the focused line", keys: ["c"] },
      { label: "Next comment", keys: ["n"] },
      { label: "Finish your review", keys: ["r"] },
    ],
  },
  {
    title: "Forms",
    shortcuts: [
      { label: "Run a takeover command", keys: ["enter"] },
      { label: "New line in a takeover command", keys: ["shift", "enter"] },
    ],
  },
];

const LABELS: Record<Platform, Record<KeyToken, string>> = {
  mac: { mod: "⌘", shift: "⇧", enter: "↵", esc: "Esc", up: "↑", down: "↓", j: "J", k: "K", c: "C", v: "V", s: "S", n: "N", r: "R", "/": "/", "?": "?", "[": "[" },
  other: { mod: "Ctrl", shift: "Shift", enter: "Enter", esc: "Esc", up: "↑", down: "↓", j: "J", k: "K", c: "C", v: "V", s: "S", n: "N", r: "R", "/": "/", "?": "?", "[": "[" },
};

const SPOKEN: Record<Platform, Record<KeyToken, string>> = {
  mac: { mod: "Command", shift: "Shift", enter: "Return", esc: "Escape", up: "Up", down: "Down", j: "J", k: "K", c: "C", v: "V", s: "S", n: "N", r: "R", "/": "Slash", "?": "Question mark", "[": "Left bracket" },
  other: { mod: "Control", shift: "Shift", enter: "Enter", esc: "Escape", up: "Up", down: "Down", j: "J", k: "K", c: "C", v: "V", s: "S", n: "N", r: "R", "/": "Slash", "?": "Question mark", "[": "Left bracket" },
};

export const keyLabel = (key: KeyToken, platform: Platform): string => LABELS[platform][key];

export const spokenKeys = (keys: readonly KeyToken[], platform: Platform): string => keys.map((key) => SPOKEN[platform][key]).join(" ");

export const platformOf = (name: string): Platform => (/mac|iphone|ipad/i.test(name) ? "mac" : "other");

export type LayerKey = "palette" | "shortcuts";

/**
 * ⌘K on a Mac, Ctrl+K elsewhere, opens the palette even from a text field, as in most apps. Ctrl+K on a Mac stays the
 * native delete-to-end-of-line. `?` opens the shortcuts only outside a field, so it can still be typed.
 */
export function layerKeyOf(event: { key: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, typing: boolean, platform: Platform = "mac"): LayerKey | null {
  const mod = platform === "mac" ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") return "palette";
  if (event.key === "?" && !event.metaKey && !event.ctrlKey && !event.altKey && !typing) return "shortcuts";
  return null;
}
