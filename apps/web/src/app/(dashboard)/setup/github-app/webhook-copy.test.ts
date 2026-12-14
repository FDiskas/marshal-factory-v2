import { expect, test } from "bun:test";
import { webhookRunNote } from "./webhook-copy";

test("a rotation waits, re-reading the page, until the stored secret's mark changes, then says it landed", () => {
  const rotation = { rotate: true, from: "aaaaaaaaaaaa" };
  expect(webhookRunNote(rotation, "aaaaaaaaaaaa", false)).toMatchObject({ waiting: true, failed: false, text: expect.stringContaining("Rotating the secret") as string });
  expect(webhookRunNote(rotation, "bbbbbbbbbbbb", false)).toEqual({ waiting: false, failed: false, text: "Secret rotated. GitHub signs every delivery with the new one." });
});

test("a first configure lands once a secret is stored at all", () => {
  const first = { rotate: false, from: null };
  expect(webhookRunNote(first, null, false)).toMatchObject({ waiting: true, text: expect.stringContaining("Configuring the webhook") as string });
  expect(webhookRunNote(first, "cccccccccccc", false)).toMatchObject({ waiting: false, failed: false, text: expect.stringContaining("Webhook configured") as string });
});

test("a run whose secret never lands stops waiting and says it may have failed", () => {
  expect(webhookRunNote({ rotate: true, from: "aaaaaaaaaaaa" }, "aaaaaaaaaaaa", true)).toMatchObject({ waiting: false, failed: true, text: expect.stringContaining("may have failed") as string });
  expect(webhookRunNote({ rotate: true, from: "aaaaaaaaaaaa" }, "bbbbbbbbbbbb", true), "a landed run stays landed").toMatchObject({ failed: false });
});
