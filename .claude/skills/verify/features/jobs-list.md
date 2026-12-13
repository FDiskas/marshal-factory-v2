# Jobs list

`/jobs` lists every job, 50 to a page, grouped by stage group: `Waiting`, `Active`, `Failed`, `Merged`, then `Archived`. Each group has a sticky header with its count and collapses on a click. Inside a group, rows run newest claim first. A row shows the stage dot, the key, the title, a short status chip (or the stage name when nothing is worth a chip), the repository, the agent and model chip, the model spend with the compute estimate, and the age of the last activity. Columns drop from the right as the list gets narrower: agent, spend, repository, then key. Filters live in the URL query: stage group, repository, agent, model, source and a period on the last activity. A `Layout` switch in the header picks `List` or `Board` ([Board](./board.md)). Opening a row or card opens the job in a side panel. Every signed-in member sees the page.

## Sub-features

- `list-order` sorts by `jobs.claimed_at`, then the job id, both descending. Local.
- `list-groups` puts each row in the group of its stage, and an archived job in `Archived`. A job still on the board takes its stage, spend and status from the live board feed, so it moves group without a reload. A job whose card leaves the board keeps the last card it had until the page is read again, and with a `Stage` filter a row whose card moves out of that group leaves the list. When every row has moved out, the list shows `No jobs match` with `Reload` and `Clear the stage filter`. Local.
- `list-status` maps each attention kind to a short chip (`Question`, `Review`, `Failed`, `Interrupted`, `Taken over`, `Ready to merge` and so on), then failed CI, then recipe checks that failed or do not cover the head (`Checks failed`, `Not verified`), then running or passed CI, then passing recipe checks, then `Working` while a turn runs. A passing CI never hides a recipe failure. The long sentence stays in the panel. Archived rows add an `archived` badge. Local for `Question` and `Failed`.
- `list-spend` shows the same model spend and compute estimate as the board card, read by `jobSpends`. Tokens are on the job page and `/spend`. Local for a Claude job. The not metered path needs another harness and is covered by `packages/db/src/job-list.test.ts`.
- `list-filters` reads `stage` (`active`, `waiting`, `merged`, `failed`, `archived`), `repo`, `harness`, `model` (`default` for the agent's default, or a model id), `source`, `period` (`7d`, `30d`, `90d`, `month`, `custom` with `from` and `to` as UTC days). `view` (`board`, or absent for the list) and `job` (the panel's job id) ride along with them. The board shows only `Repository`, `Agent` and `Model`; its `Apply` and `Clear` keep the list-only filters for the list, and `Clear` shows only while a board filter is set. A value the page cannot read counts as unset. Local.
- `list-pages` shows `Older` while more jobs match, with the cursor in `after`, and `Newest` to go back. Not local in practice: a run rarely holds 50 jobs, so `packages/db/src/job-list.test.ts` walks the pages one job at a time.
- `list-archived` lists a job that retention archived under `Stage` `Archived` only, and with any stage it carries an `archived` badge after its stage. `Merged` and `Failed` hold the finished jobs still on the board. A pruned job is not listed. Not reachable through the page alone: `checks/retention.ts` calls the `retention` task with a future `at`, as in `board-archived` in [Board](./board.md), then reads both groups and the unfiltered list.
- `list-panel` opens the job in a right-hand panel when a row or card is clicked or Enter is pressed on the active one. The URL gains `job=<id>` in the browser, without a server render, so a reload or a shared link opens the same panel (rendered on the server), and Back closes a panel that a click opened. The open row or card gets a blue ring and `aria-current`. Enter moves focus to the panel's heading, in the side panel and in the narrow screen's sheet. The panel mounts the job page's detail with its own live feed; its tabs stay inside the panel. `J`/`K` and the arrows move the active row (in the board, card by card, column by column), one step per press (a held key moves once, and its repeats keep the list from scrolling), and while the panel is open it follows the keys only: the panel's job loads on its own, 150 ms after the walk pauses, and a collapsed group, a new page, the layout switch or the live feed never change it. Keys pressed inside the panel's body scroll the panel, except `Esc`, which closes it. `Full screen` or `F` goes to `/jobs/<id>`. Keys typed into a field, a dialog or a menu are left alone. A panel that cannot load says so inside the panel with `Try again`, and the next visit to that job loads it again. Below the `md` width the panel is a sheet. Local.
- `list-claimed` keeps `jobs.claimed_at`, the `job.claimed` time, which migration 0044 backfills. Local.

## How to get to it (user POV)

- Click `Jobs` in the sidebar.
- Pick filters in the bar above the list and click `Apply`. `Clear` goes back to every job. `From` and `To` show while the period is `Custom range`.
- Click a row to open the job in the panel. Press `F` or click `Full screen` for the job page.

## Driving it with Playwright

Preconditions:

- Baseline from the README.

- **Check.** `bun .claude/skills/verify/checks/jobs-list.ts` files two jobs, waits for the first to end turn 1, opens `Jobs` from the sidebar, and reads `getByRole("table", { name: "Jobs" })`. It waits for both jobs to reach `waiting`, then asserts the order inside the `Waiting` group (`tbody[data-group=waiting] td[data-title]`), and the repository, `Claude Code · Default`, a model spend and a `~$` compute on the first job's row (`tr[data-job="<id>"]`). It then picks `Stage` `Waiting`, then `Source` `GitHub` (`No jobs match`), opens a 2020 custom range, opens unreadable parameters, clicks the first title, finds the panel (`getByRole("complementary", { name: "Job" })`) and the selected row (`tr[data-selected]`), and follows `Full screen` to the job page. It saves `01-jobs.png`, `02-waiting.png` and `03-no-match.png`.
- **Retention check.** `bun .claude/skills/verify/checks/retention.ts` files a job, stops it, runs `retention` at now plus 8 days, and finds the row under `Stage` `Archived` with `failed` and `archived`, and not under `Failed`. After a run at now plus 100 days the row is gone from `/jobs`, and the job page shows the summary with `Turns` and `Spend`. The `/spend` totals for today and `spendSummary` at a fixed now are the same before and after. It saves `01-spend-before.png`, `02-jobs-archived.png`, `03-pruned-job.png` and `04-spend-after.png`.
- **Proof.** `jobs.claimed_at` equals the `job.claimed` event's `created_at` at millisecond precision, and `db.sh rebuild-check` exits 0.

## Gotchas

- The projection writes JavaScript dates, so `claimed_at`, like `stage_at`, keeps milliseconds. Compare it with `date_trunc('milliseconds', created_at)`.
- The filter form is a plain GET form, so empty selects appear in the URL as `repo=` and the like. They read as unset.
- The check reads the list at the default 1280 px viewport. Narrower, the repository column drops and the repository assertion fails.
- The page fills the window between the header and footer bands, and the list scrolls inside it, not the window.
- The last activity is the later of the last stage move and the latest turn request, start or end.
