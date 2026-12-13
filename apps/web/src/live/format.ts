import { computeUsd, type CredentialSource, type FailureCause, formatRate, knownSpendUsd, type ModelSpend, type SpendLine, SCREENSHOT_LIMITS, type ScreenshotRejection, totalTokens, type TurnMetering, type TurnOutcome, type TurnState, type TurnTokens } from "@factory/core";

export const formatUsd = (usd: number) => (usd < 0.01 ? `$${usd.toFixed(4)}` : `$${usd.toFixed(2)}`);

export function formatTokens(n: number): string {
  if (n < 1000) return String(n);
  if (n < 999_950) return `${(n / 1000).toFixed(1)}k`;
  return `${(n / 1_000_000).toFixed(1)}M`;
}

export interface SpendText {
  text: string;
  title: string | null;
}

const count = (n: number) => n.toLocaleString("en-US");

export const tokensTitle = (t: TurnTokens) => `${count(t.input)} in, ${count(t.output)} out, ${count(t.cacheRead)} cache read, ${count(t.cacheWrite)} cache write`;

const tokensText = (t: TurnTokens) => `${formatTokens(totalTokens(t))} tokens`;

export function meteringText(metering: TurnMetering): SpendText {
  switch (metering.kind) {
    case "cost":
      return { text: formatUsd(metering.usd), title: metering.tokens && tokensTitle(metering.tokens) };
    case "tokens":
      return { text: tokensText(metering.tokens), title: `${tokensTitle(metering.tokens)}. The harness reports no price.` };
    case "not_metered":
      return { text: "not metered", title: "The harness reported no cost and no tokens for this turn." };
  }
}

export function modelSpendText(spend: ModelSpend, empty = "No cost yet"): SpendText {
  const unmetered = spend.unmeteredTurns > 0 ? `${spend.unmeteredTurns} ${spend.unmeteredTurns === 1 ? "turn" : "turns"} not metered` : null;
  const parts = [spend.usd === null ? null : formatUsd(spend.usd), spend.unpricedTokens && tokensText(spend.unpricedTokens), unmetered].filter((p) => p !== null);
  if (parts.length === 0) return { text: empty, title: null };
  if (parts.length === 1 && unmetered) return { text: "not metered", title: `${unmetered}: the harness reported no cost and no tokens.` };
  const notes = [spend.tokens && tokensTitle(spend.tokens), spend.unpricedTokens && (spend.usd === null ? "The harness reports no price" : `${formatTokens(totalTokens(spend.unpricedTokens))} of them came from turns with no price`), unmetered && `${unmetered}: the harness reported no cost and no tokens`];
  return { text: parts.join(" + "), title: notes.filter((n) => n !== null).join(". ") || null };
}

export const CREDENTIAL_TEXT: Record<CredentialSource, string> = { subscription: "Subscription", api_key: "API key", proxy: "Server key" };

export function computePrice(seconds: number, usdPerHour: number): string {
  const usd = computeUsd(seconds, usdPerHour);
  if (usd === 0) return "$0.00";
  return usd < 0.01 ? "<$0.01" : `~${formatUsd(usd)}`;
}

/** The known spend of a line: its priced model spend plus the compute estimate, marked `~` when the estimate is in it. `no price` when turns ran and nothing in the line has a price. */
export function spendText(line: SpendLine, usdPerHour: number): string {
  const compute = computeUsd(line.computeSeconds, usdPerHour);
  if (line.model.usd === null && compute === 0) return line.turns > 0 ? "no price" : "$0.00";
  const usd = knownSpendUsd(line, usdPerHour);
  if (compute === 0) return formatUsd(usd);
  return usd < 0.01 ? "<$0.01" : `~${formatUsd(usd)}`;
}

/** The turns a known spend leaves out: those with only tokens, and those not metered at all. Null when every turn has a price. */
export function unpricedText(model: ModelSpend): string | null {
  const tokens = model.usd === null ? model.tokens : model.unpricedTokens;
  const parts = [tokens && `${formatTokens(totalTokens(tokens))} tokens with no price`, model.unmeteredTurns > 0 && `${model.unmeteredTurns} ${model.unmeteredTurns === 1 ? "turn" : "turns"} not metered`].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

export function computeText(seconds: number, usdPerHour: number): SpendText {
  return {
    text: `${computePrice(seconds, usdPerHour)} compute`,
    title: `Estimate: the sandbox was awake about ${formatElapsed(seconds * 1000)}, at up to ${formatRate(usdPerHour)}. Render records no suspend, so each piece of work counts until 15 minutes after it ends.`,
  };
}

export const OUTCOME_TEXT: Record<TurnOutcome, string> = {
  done: "done",
  cancelled: "cancelled",
  failed_agent: "the agent failed",
  failed_lost: "the driver was lost",
  failed_start: "could not start",
  failed_protocol: "the driver's log broke protocol",
  failed_sandbox: "the sandbox is gone",
  stopped_deadline: "stopped at the deadline",
  failed_no_github_app: "no GitHub App is set up",
  failed_github_not_installed: "GitHub App not installed",
  failed_not_connected: "the harness is not connected; connect it on the Connect page",
  failed_setup: "the repository's setup failed",
  interrupted: "interrupted",
};

export function outcomeText(outcome: TurnOutcome, repo: string | null): string {
  if (outcome === "failed_github_not_installed" && repo) return `GitHub App not installed on ${repo}`;
  return OUTCOME_TEXT[outcome];
}

export const STATE_TEXT: Record<TurnState, string> = { pending: "Starting", running: "Running", done: "Done", cancelled: "Cancelled", failed: "Failed" };

/** "12s", "3m 12s", "2h 5m", "3d 4h". */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export const FAILURE_TEXT: Readonly<Record<FailureCause, string>> = {
  stop: "Stopped",
  closed: "PR closed on GitHub",
  turn_failed: "A turn failed",
  report: "The agent could not do the task",
  watchdog: "Given up by an older factory",
  reclaim: "Given up by an older factory",
};

const mib = (bytes: number) => `${bytes / 2 ** 20} MiB`;

export const SCREENSHOT_REJECTION_TEXT: Readonly<Record<ScreenshotRejection, string>> = {
  missing: "the file was not in the screenshot directory",
  not_regular: "it was not a regular file, such as a link or a folder",
  too_large: `the file was over ${mib(SCREENSHOT_LIMITS.fileBytes)}`,
  over_total: `the screenshots together were over ${mib(SCREENSHOT_LIMITS.totalBytes)}`,
  unreadable: "the file could not be read",
  not_png: "it was not a PNG",
  corrupt_png: "the PNG was damaged",
  oversized_image: `the image was over ${SCREENSHOT_LIMITS.maxEdge} pixels on a side, ${SCREENSHOT_LIMITS.maxPixels / 1_000_000} megapixels, or ${SCREENSHOT_LIMITS.rawBytes / (1024 * 1024)} MiB once decoded`,
  secret: "it looked like it held a secret",
  store_refused: "GitHub refused to store it",
};
