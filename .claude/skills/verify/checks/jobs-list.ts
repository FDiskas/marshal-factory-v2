import { $ } from "bun";
import { join } from "node:path";
import { openDashboard } from "../scripts/drive";

const TURN_BUDGET_MS = 600_000;
const stamp = new Date().toISOString();
const first = `verify jobs-list first ${stamp}`;
const second = `verify jobs-list second ${stamp}`;
const db = join(import.meta.dir, "../scripts/db.sh");

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

const dashboard = await openDashboard("jobs-list");
const { page, note, capture } = dashboard;
try {
  const file = async (task: string) => {
    await page.goto("/");
    await page.getByRole("textbox", { name: "Task" }).fill(task);
    await page.getByRole("button", { name: "Start job" }).click();
    await page.waitForURL(/\/jobs\/[^/]+$/);
    return decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1) ?? "");
  };
  const firstJob = await file(first);
  await page.getByRole("list", { name: "Timeline" }).getByText(/Turn 1 ended/).waitFor({ timeout: TURN_BUDGET_MS });
  const secondJob = await file(second);
  for (let i = 0; i < TURN_BUDGET_MS / 1_000 && (await $`${db} rows ${`select stage from jobs where id = '${secondJob}'`}`.text()).trim() !== "waiting"; i++) await Bun.sleep(1_000);
  note({ step: "filed", firstJob, secondJob });

  await page.getByRole("complementary", { name: "Sidebar" }).getByRole("link", { name: "Jobs" }).click();
  await page.waitForURL(/\/jobs$/);
  const list = page.getByRole("region", { name: "Jobs" });
  await list.waitFor();
  await capture("01-jobs", "main");
  const titles = await list.locator("section[data-group=waiting] [data-title]").allInnerTexts();
  assert(titles.indexOf(second) === 0 && titles.indexOf(first) === 1, `both jobs ended turn 1 at waiting, newest claim first: ${titles.join(" | ")}`);
  const firstRow = (await list.locator(`li[data-job="${firstJob}"]`).innerText()).replace(/\s+/g, " ");
  note({ step: "list", titles, firstRow });
  assert(firstRow.includes("Claude Code · Default"), `the row names the agent and model: ${firstRow}`);
  assert(firstRow.includes("Question"), `the row's pill says what the job waits on: ${firstRow}`);

  const filters = page.getByRole("button", { name: /^Filter/ });
  await filters.click();
  await page.getByRole("combobox", { name: "Stage" }).selectOption("waiting");
  await page.getByRole("button", { name: "Apply" }).click();
  await page.waitForURL(/stage=waiting/);
  await capture("02-waiting", "main");
  const waiting = await page.getByRole("region", { name: "Jobs" }).locator("[data-title]").allInnerTexts();
  const crumb = (await page.getByRole("heading", { level: 1, name: "Jobs" }).locator("..").innerText()).replace(/\s+/g, " ");
  assert(crumb.includes("Needs you"), `the header crumb names the stage filter: ${crumb}`);
  note({ step: "stage filter", url: page.url(), waiting });
  assert(waiting.includes(first), `the job that ended turn 1 at waiting is in Needs you: ${waiting.join(" | ")}`);

  await page.getByRole("button", { name: "Filter, 1 active" }).click();
  await page.getByRole("combobox", { name: "Source" }).selectOption("github");
  await page.getByRole("button", { name: "Apply" }).click();
  await page.waitForURL(/source=github/);
  await page.getByText("No jobs match").waitFor();
  await capture("03-no-match", "main");
  note({ step: "source filter", url: page.url() });

  await page.goto("/jobs?period=custom&from=2020-01-01&to=2020-01-31");
  await page.getByText("No jobs match").waitFor();
  note({ step: "period filter before any job", url: page.url() });

  await page.goto("/jobs?stage=bogus&after=garbage");
  await page.getByRole("region", { name: "Jobs" }).waitFor();
  note({ step: "unreadable parameters read as unset" });

  await page.getByRole("region", { name: "Jobs" }).getByRole("link", { name: first }).click();
  await page.waitForURL((url) => url.searchParams.get("job") === firstJob);
  const panel = page.getByRole("complementary", { name: "Job" });
  await panel.getByRole("list", { name: "Timeline" }).waitFor();
  assert((await page.locator(`li[data-job="${firstJob}"][data-selected]`).count()) === 1, "the opened row is the selected one");
  const header = (await panel.locator("header").first().innerText()).replace(/\s+/g, " ");
  const repo = (await $`${db} rows ${`select repo from jobs where id = '${firstJob}'`}`.text()).trim();
  note({ step: "panel header", header });
  assert(repo !== "" && header.includes(repo), `the panel names the repository ${repo}: ${header}`);
  assert(/\$\d+\.\d+/.test(header) && /(~\$\d+\.\d+|<\$0\.01)/.test(header), `the panel shows the model spend and the compute estimate: ${header}`);
  note({ step: "row opens the job in the side panel", url: page.url() });
  await panel.getByRole("link", { name: /Full screen/ }).click();
  await page.waitForURL((url) => decodeURIComponent(url.pathname) === `/jobs/${firstJob}`);
  note({ step: "Full screen opens the job page", url: page.url() });

  const [stored, claimed] = (await $`${db} rows ${`select (extract(epoch from j.claimed_at) * 1000000)::bigint, (extract(epoch from date_trunc('milliseconds', e.created_at)) * 1000000)::bigint from jobs j join events e on e.stream = 'job:' || j.id and e.type = 'job.claimed' where j.id = '${firstJob}'`}`.text()).trim().split("|");
  note({ step: "claimed_at", stored, claimed });
  assert(stored !== undefined && stored === claimed, `jobs.claimed_at is the job.claimed time: ${stored} vs ${claimed}`);

  const rebuild = await $`${db} rebuild-check`.nothrow();
  note({ step: "rebuild-check", exitCode: rebuild.exitCode });
  assert(rebuild.exitCode === 0, `projections equal a replay:\n${rebuild.stdout}`);
  console.log(JSON.stringify({ ok: true, firstJob, secondJob, evidence: dashboard.evidence }));
} finally {
  await dashboard.close();
}
