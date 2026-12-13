# New job and live timeline

The owner describes a change in the composer on `/` ([Home](./home.md)) and starts a job. The browser lands on the job page, which streams every stored event of the job as a timeline row while the agent works, and survives reloads and dropped connections without losing or repeating a row.

## Sub-features

- `job-submit` creates a job from the composer and opens its page. The composer is one `Task` textarea with a toolbar under it: the `Harness` radio group (one pill per harness), the `Model` select and the `Start job` icon button. The `Repository` radio group sits in the tray under the box ([Home](./home.md)). A harness that is not connected is a disabled pill, hidden below the box's `@lg` width. A refused start shows its reason under the tray and keeps every field. Local.
- `job-header` shows the title as the `h1`, then one meta line separated by `·`: the stage badge, `Attempt <n>`, the run state, harness, model and where the harness came from (`from label`, `picked when filed`, `from repo default`, `from workspace default`), model spend and compute estimate ([Spend](./spend.md)), the repo in mono, the PR link, and the live status at the end. Under it the `list` named `Stages` walks the main path from queued to merged: done steps carry a check, the current step (`aria-current="step"`) its stage color, and a waiting or failed job marks the step it stood on with `Needs you` or `Failed`. `Take over` (the `Driver` region) and `Stop job` sit beside the title. Local.
- `job-focus` puts one panel under the header, the most urgent thing to do now: the open `Question`, the `Merge` (or the merge `Watch`), the failed PR's `Retry PR`, the failed job's `Retry job`, or the `Controls` (message box and `Interrupt`). A hold adds the `Driver` strip above it. The prompt, `Recipe checks` and `Attempts` are closed hairline rows under the focus; each opens on a click. When the focus is the merge or a failed PR, the message box is the `Message the agent` row. Local, except the merge, which needs a PR.
- `job-timeline` streams rows (`Queued`, `Turn 1 requested`, `Turn 1 started in sandbox …`, tool calls, stage reports, `PR requested: …`, the agent's message, `Turn 1 ended: done · $…`). The timeline always ends in one empty `status` region. While the feed is live, no stop is pending and the latest turn is pending or running, a braille loader fills it, reading `Starting the sandbox` or `Agent working`; the comet animates only while on screen. Local.
- `job-reload` keeps every row after a reload mid-turn and adds no duplicate. Local.
- `job-reconnect` shows `Reconnecting`, then `Live`, after the network drops under the open stream. Local.
- `job-setup` runs the repository's recipe in the job's sandbox before turn 1 starts, when the repository has one. The timeline shows `Pinned the repository's recipe <short hash> for this attempt.` and `Ran the repository's setup.` A setup that fails shows `Setup failed: <step> (exit <code>).`, or `Setup failed: <step>.` with no code when it never ran or left a secret behind, with the end of its log under `Setup log`, ends the turn `the repository's setup failed`, and fails the job. Local, with setup commands that only write inside the scratch checkout, because `LocalSandboxApi` runs them on this machine as you. Real apt installs, pinned runtimes, `runuser` as the agent user and the recipe's egress hosts are Render only.
- `job-checks` runs the pinned recipe's checks at each PR head in a sandbox of its own (`runChecks`). The `Recipe checks` row on the job page shows `Checks passed at <sha>` or `Checks failed at <sha>: <n>/<m> passed` on its button, and opened, each check with `passed` or `exited <code>`, and a failing check's output under `<Check> output`, with secret values `[redacted]`. The timeline adds the same as one row, and `Started the recipe's checks at <sha> in a sandbox of their own.` when the reactor starts it. The checks do not gate the merge. The task itself is local: `checks/recipe-checks.ts` starts it under the reactor's key at the scratch head, and it fetches that commit from the job's own scratch checkout. The reactor's `start_checks` step is Render only, because it needs an open PR.
- `job-pr` turns `PR requested` into a pushed branch and an open PR. Render only. Locally `openPr` settles as `failed: scratch_workspace`, and the job moves to `waiting` with a question.

## How to get to it (user POV)

- Fill `Task` on `/` and choose `Start job`.
- Press Enter, or ⌘ Enter, in the `Task` textbox. Shift Enter adds a line.
- Press `/` or `c` anywhere on `/` outside a field to focus `Task`.
- Open an item in the Inbox, or a row on `/jobs`, to reach an existing job's page.

## Driving it with Playwright

Preconditions:

- Baseline from the README. `bun .claude/skills/verify/checks/new-job.ts` runs the whole recipe below.

- **Submit.** Fill `getByRole("textbox", { name: "Task" })` and click `getByRole("button", { name: "Start job" })`. The URL becomes `/jobs/dashboard%3A<uuid>` within a second. The `Harness` radio `Claude Code` starts checked, and the `Model` combobox reads `Default model`, whose posted value is empty. `Model` is a coss `Select`: click it, then `getByRole("option", { name })`. Pick a repository with `repoPill(page, <repo>).click()` and read the posted harness and model ids with `composerPreset(page)`, both from `scripts/drive.ts`.
- **Header.** `getByRole("heading", { level: 1, name: <task> })` appears with the stage text and `Live`.
- **Stream.** In `getByRole("list", { name: "Timeline" })`, `Turn 1 started` appears within 30 s, then the fixture's rows, then `Turn 1 ended: done · $0.0000`. The stage text moves to `implementing`, then `verifying`.
- **Reload.** Reload after `Turn 1 started`. The rows come back, and new rows keep arriving.
- **Reconnect.** Call `context.setOffline(true)` for a few seconds mid-turn, then `false`. The page shows `Reconnecting`, then `Live`, and the final row count matches a page that never went offline.
- **Proof.** `db.sh job <id>` lists the events. `db.sh cursors <id>` prints nothing. The timeline has one row per displayed event and no row repeats.
- **Setup.** Serve a fake GitHub whose repository holds `.factory/setup.json`, add it on `/repos` and wait for its recipe (see [Repositories](./repositories.md)), then pick it with `repoPill(page, <repo>)` and start a job. The rows above appear before `Turn 1 started`. The setup ran in `$FACTORY_LOCAL_SANDBOX_ROOT/workspace/<job key>/`, where a marker file the recipe wrote proves it. On the attempt stream `workspace.set_up` sits between `workspace.prepared` and `turn.started`. For a failing recipe, `getByLabel("Setup log")` holds the scrubbed end of the log, the attempt has no `turn.started`, and `turn.ended` reads `failed_setup`. `bun .claude/skills/verify/checks/recipe-setup.ts` runs both.
- **Checks.** With a recipe that names checks and a saved secret, let turn 1 end, read the scratch head with `git -C $FACTORY_LOCAL_SANDBOX_ROOT/workspace/<job key> rev-parse HEAD`, and start `runChecks` with `{ job, attempt: 1, sha }` under `checksKey` through `renderTasks(…, { localDev: true })`. Wait for one `checks.finished` on the attempt stream. Reload the job page: `getByRole("region", { name: "Recipe checks" })` names the result on its button. Click the button to open the row, and `getByLabel("Lint output")` holds the scrubbed tail. `jobs.evidence` holds the summary, no event holds the value, and no `sandboxes/` entry names the `chk-…` sandbox. `bun .claude/skills/verify/checks/recipe-checks.ts` runs it.

## Gotchas

- The local agent is a recording. Every job gets the same rows (`hello.txt`, `report_stage`, `request_pr`) whatever the task says. Prove the pipeline, not the agent's answer.
- After the turn, the local job moves to `waiting`, because the scratch workspace has no GitHub base to open a PR from. See [Inbox and activity](./inbox-and-activity.md) for the question it asks.
- A `job.stage_changed` with cause `report` moves the header and adds no row. Count rows against displayed event types, not against every event.
- `window.__factoryFeedLag` holds the per-event feed latency in every build. Read it with `page.evaluate` when a change could slow the stream.
