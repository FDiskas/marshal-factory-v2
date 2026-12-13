# Spend

Every place that shows spend shows the model spend and an estimate of the sandbox compute: the board card, the job page header, each attempt in the Attempts list, the end row of each turn in the timeline, and the `/spend` page. The jobs list leaves it to the side panel, which shows the job page header. A turn shows its price, its tokens when the harness reports no price, or `not metered`. The compute estimate reads `~$0.16 compute`, or `<$0.01 compute` under a cent, and its title starts with `Estimate:`. The `/spend` page totals a period and breaks it down by agent, model and repository.

## Sub-features

- `spend-turn` shows `Turn n ended: <outcome> · $0.0000`, `· 12.3k tokens` or `· not metered` on the turn's end row. The title holds the in, out and cache token counts. Local for the price path. The local agent is Claude, and the local proxy records no model calls, so the price is `$0.0000` and the tokens are in the title. The tokens and not metered paths need a harness without a price (Codex, Cursor), which has no successful local recording, so they are covered by `apps/web/src/live/timeline.test.ts` and `packages/db/src/board.test.ts`.
- `spend-header` shows the job's model spend and `~$x compute` in the job page header, summed over every attempt, with ` in total` after a price when the job is on attempt 2 or later. Local.
- `spend-card` shows the same model spend and compute estimate on the board card. The card carries the job's awake windows, and the browser prices them at its own clock. Local.
- `spend-attempts` shows each attempt's model spend and compute in the Attempts list. Not local: attempt 2 never starts locally (see `ctl-retry` in [Job controls](./job-controls.md)), so `apps/web/src/live/timeline.test.ts` covers it.
- `spend-tokens` stores the driver's tokens on the turn row (`input_tokens`, `output_tokens`, `cache_read_tokens`, `cache_write_tokens`). Local.
- `spend-page` shows `/spend` for a period: `Last 7 days`, `Last 30 days` (the default), `This month` (UTC) or a custom range of UTC days. The `Totals` region is a stats strip of the model spend, the compute estimate (its value's title starts `Up to $`), the turns with the not metered count, and the tokens. Under it, the `Spend over time` region charts one bar per UTC day of the period, switchable between `Model spend`, `Compute estimate` and `Turns`, with the same numbers in a screen-reader table. A period over 92 days charts ISO weeks (from Monday), and one over 92 weeks charts months, showing only the newest 92 months; the totals and tables still cover the whole period. The header notes `first day partial` (or week) when the period starts after its first bucket does, as `Last 7 days` and `Last 30 days` do, and `newest 92 months shown` when the series is cut. Each bar takes keyboard focus (arrow keys, Home and End move it) and a tap, and shows the same readout as a hover; an unpriced bucket reads `no price`. The chart is left out when nothing ran. Three tables, `By agent`, `By model` and `By repository`, show the same columns per line, with a thin bar under each name sized by its known price (model spend plus the compute estimate), or by turns when nothing is priced. `summarizeSpend` in `packages/core/src/spend-report.ts` builds the series (`series`, with its `bucket`) from each turn's `ended_at` and the awake windows split at bucket boundaries. A turn counts in the period it ended in. Compute counts each attempt sandbox's awake time inside the period, under the job's agent, model and repository. A pruned job still counts, from `pruned_turns` and the awake windows on `pruned_jobs`, so the totals do not change when retention prunes a job (`packages/db/src/retention.test.ts` and `checks/retention.ts`). Local for a Claude job; the tokens and not metered lines are covered by `packages/db/src/job-list.test.ts`.

## How to get to it (user POV)

- Open a job from the board. The meta line under the title shows the spend after the harness and model.
- Hover the compute estimate to read how long the sandbox was awake and the hourly rate.
- Open `/` and find the job's card. The spend sits at the bottom right, before the PR link.
- Click `Spend` in the sidebar for the totals. Pick a `Period` and click `Apply`.

## Driving it with Playwright

Preconditions:

- Baseline from the README.

- **Check.** `bun .claude/skills/verify/checks/spend.ts` files a job, waits for `Turn 1 ended`, reads the end row and `main header`, reads the turn row's token columns through `db.sh`, then reads the board card on `/jobs?view=board` through `getByRole("link", { name: "Open <task>" })` and its parent. It saves `01-job-header.png` and `02-board-card.png`.
- **Server HTML.** The check fetches the job page with the signed-in session and asserts the compute estimate is in the HTML, before any script runs.
- **Agreement.** The board builds the awake windows in `jobSpends` and the page in `foldFeed`, from the same events. The check reads the awake time from each title. The board is read a few seconds after the page, so the check accepts a board time up to 30 seconds longer.
- **Proof.** `db.sh rebuild-check` exits 0, and `db.sh rows "select input_tokens from turns where job = '<id>'"` is not empty.
- **Spend page check.** `bun .claude/skills/verify/checks/spend-page.ts` files a job, waits for `Turn 1 ended`, opens `Spend` from the sidebar, and reads `getByRole("region", { name: "Totals" })` and the compute value's title. Its `Turns` equals the count of turns and pruned turns that started and ended in the last 30 days, read through `db.sh`. The `Claude Code` rows of `By agent` and `By model` carry every turn, and `By repository` names the job's repository. A 2020 custom range shows `Nothing ran in this period.`, `no price`, and `from 2020-01-01 00:00 to 2020-02-01 00:00 UTC` in the header, and `This month` matches the turns since the first of the month. It saves `01-spend.png` and `02-empty-range.png`.

## Gotchas

- Before hydration, the board and the job page price compute at the server's read time. After hydration they use the browser's clock, so the value can jump by the clock skew between the two.
- The estimate keeps growing for 15 minutes after the last turn ends (the idle tail), and stops at `sandbox.released`.
- Locally the model spend reads `$0.0000`, because the local proxy records no model calls.
