/** The button's name, which every sentence that tells the owner to press it repeats. A plain module, so the server page can call it. */
export const webhookButton = (secretStored: boolean) => (secretStored ? "Rotate the webhook secret" : "Configure webhook");

/** How long a run may take before the card stops waiting for it and says it has not landed. */
export const WEBHOOK_WAIT_MS = 90_000;

/**
 * `from` is the stored secret's mark when the button was pressed, and `mark` the one the page shows now: a new mark is
 * the run's own secret landing, for a first configure and a rotation alike. `late` is set once WEBHOOK_WAIT_MS has passed.
 */
export function webhookRunNote(run: { rotate: boolean; from: string | null }, mark: string | null, late: boolean): { text: string; waiting: boolean; failed: boolean } {
  if (mark !== null && mark !== run.from) {
    return { text: run.rotate ? "Secret rotated. GitHub signs every delivery with the new one." : "Webhook configured. GitHub signs every delivery with the stored secret.", waiting: false, failed: false };
  }
  if (late) return { text: "The webhook task has not stored a new secret yet. It may have failed: read the workflow logs, then try again.", waiting: false, failed: true };
  return { text: run.rotate ? "Rotating the secret. This card updates once GitHub holds the new one." : "Configuring the webhook. The secret shows as stored once GitHub accepts it.", waiting: true, failed: false };
}
