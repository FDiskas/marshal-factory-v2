# Home

`/` answers "what needs me?" first. A stats strip sits at the top. Under it come the setup line and the base snapshot status row, for the owner only. Then comes the composer that starts a job ([New job](./new-job.md)), and two compact lists: `Needs you` and `Running`. Each row links to its job. Home has no board.

## Sub-features

- `home-stats` is the `Factory at a glance` description list. `Needs you` counts the Inbox items, as the sidebar badge does, and turns blue (`data-tone="accent"`) while it is above 0. `Running` counts the jobs in an active stage that need nobody, and its hint counts the turns starting or running now. `Merged, 7 days` counts the board's jobs that moved to `merged` in the last seven days. An archived job leaves the board, so it leaves this count too. `Spend, 24 hours` is the model spend of the turns that ended in the last 24 hours, from `spendSummary`, with the compute estimate as its hint. It reads `$0.00` when no turn ended, `No price` when only unpriced turns ended, and `Not metered` when only unmetered turns ended. A price that leaves out unpriced tokens or unmetered turns ends in `+`, and the hint names them after the compute estimate, as in `~$0.16 compute + 2 turns not metered`. The first three update live from the board feed. Spend is read once per page load. Local.
- `home-needs-you` is the `Needs you` region. It lists `inboxOf` items in Inbox order, up to eight, with a link to `/inbox` when there are more. Each row is a link that holds a short chip (`Question`, `Review`, `Failed`, `Revert failed`, `Interrupted`, `Held, idle`), the title, the repo and the age of the item. The full sentence stays in the Inbox and on the job page. The empty state reads `Nothing needs you.` behind a flat braille line. Local.
- `home-running` is the `Running` region. It lists active-stage jobs that are not in `Needs you`, newest stage change first, up to eight, with a link to `/jobs` when there are more. Each row has the stage dot and label from `STAGE_META`, the title, the repo and the time in stage. The dot pulses while a turn is live. The empty state reads `Nothing running.` behind the same flat line. Local, while a turn runs.
- `home-recent` is the `Recent tasks` group under the composer. It offers up to three distinct titles of the newest dashboard jobs. A click puts the title in `Task` and focuses it. It is absent when no dashboard job is on the board. Local.
- `home-keys` focuses `Task` on `/` or `c` when focus is not in a field, a menu or a dialog. A held key or a key pressed during IME composition does nothing. Enter in `Task` starts the job, except during IME composition or while a start is pending. Local.

## How to get to it (user POV)

- Open `/`, or choose `Home` or the `Marshal Factory` link in the sidebar.

## Driving it with Playwright

Preconditions:

- Baseline from the README. `scripts/seed.sh` fills the lists: four `Question` rows and one `Failed` row.

- **Needs you.** After `checks/new-job.ts`, `getByRole("region", { name: "Needs you" }).getByRole("link").filter({ hasText: <task> })` reads `Question <task> <repo> <age>` and points at `/jobs/<encoded id>`. The check asserts both.
- **Stats.** `getByRole("definition")` cells sit under `getByLabel("Factory at a glance")`. Compare `Needs you` with the sidebar `Inbox` badge.
- **Running.** Raise `FACTORY_LOCAL_AGENT_DELAY_MS`, start a job, and go back to `/`. The job shows in `Running` with `Implementing` or `Verifying`, then moves to `Needs you` as a `Question` when the turn ends, with no reload.
- **Keys.** Click the page background, press `/`, and `Task` has focus. Type, press Shift Enter, and the value holds a newline and the URL stays `/`.

## Gotchas

- `Merged, 7 days` stays 0 locally, because no PR ever merges.
- Local turns record `cost_usd` 0, so `Spend, 24 hours` reads `$0.0000` after a seed, with a compute estimate in its hint.
- The full-page screenshot draws the sticky footer band over the middle of a long page. That is how `page.screenshot({ fullPage: true })` renders sticky elements, not a layout bug.
