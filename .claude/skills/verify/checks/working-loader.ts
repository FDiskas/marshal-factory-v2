import { openDashboard } from "../scripts/drive";

const task = `verify working-loader ${new Date().toISOString()}`;

const dashboard = await openDashboard("working-loader");
const { page, note, capture } = dashboard;
try {
  await page.goto("/");
  await page.getByRole("textbox", { name: "Task" }).fill(task);
  await page.getByRole("button", { name: "Start job" }).click();
  await page.waitForURL(/\/jobs\/[^/]+$/);
  const job = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1) ?? "");

  const region = page.locator('ol[aria-label="Timeline"] + [role="status"]');
  const glyphs = region.locator('[aria-hidden="true"]');
  await region.getByText("Agent working").waitFor({ timeout: 60_000 });
  await capture("01-agent-working", "main");

  const sample = async () => {
    const frames = new Set<string>();
    for (let i = 0; i < 8; i++) {
      frames.add((await glyphs.textContent()) ?? "");
      await page.waitForTimeout(60);
    }
    return frames.size;
  };
  const visibleFrames = await sample();
  if (visibleFrames < 2) throw new Error(`the comet did not animate on screen (${visibleFrames} distinct frame)`);

  await page.getByRole("tab", { name: "Command" }).click();
  await page.waitForTimeout(200);
  const hiddenFrames = await sample();
  if (hiddenFrames !== 1) throw new Error(`the comet kept animating in the hidden timeline panel (${hiddenFrames} distinct frames)`);
  await page.getByRole("tab", { name: "Timeline" }).click();
  note({ step: "comet animates only on screen", visibleFrames, hiddenFrames });

  await page.getByRole("button", { name: "Stop job" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Stop job" }).click();
  await page.waitForFunction((el) => el?.textContent === "", await region.elementHandle(), { timeout: 30_000 });
  await capture("02-stop-pending", "main");
  if ((await region.count()) !== 1) throw new Error("the live region left the page when the loader went away");
  note({ step: "a pending stop empties the persistent live region", job });
  console.log(JSON.stringify({ ok: true, job, evidence: dashboard.evidence }));
} finally {
  await dashboard.close();
}
