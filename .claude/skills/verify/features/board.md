# Board

The board is the `Board` layout of `/jobs` (`/jobs?view=board`). It shows every job on the board feed as a card in its stage column and moves cards live as stages change, without a reload. Columns sit edge to edge, split by hairlines, and each scrolls on its own. Opening a card opens the job in the side panel ([Jobs list](./jobs-list.md) describes the panel and the keys).

## Sub-features

- `board-columns` shows the regions `Queued`, `Triage`, `Investigating`, `Implementing`, `Verifying`, `PR · CI`, `Waiting on you` and `Merged`. A column with jobs has a header with its dot, name and count. An empty column folds to a narrow strip that reads its name and a faint `None`. Local.
- `board-card` shows the title, the key and repo, one status line, the agent chip with the job's model (`Claude Code · Opus 5.5`, or `Claude Code · Default` on the harness default, worded by `harnessLine` like the job page header), the time in this stage, and the model spend and compute estimate ([Spend](./spend.md)). The status line is a short label, never a sentence: `Question`, `Review`, `Failed`, `CI failed · <names>`, `Working` and the like, from `statusOf` in `apps/web/src/components/jobs/job-status.ts`, or `Taken over by <name>`. A plain click opens the side panel; the card's link still points at `/jobs/<encoded id>`, so a middle or modified click opens the job page. The panel's job gets a blue ring. Local.
- `board-evidence` shows the recipe's checks as a mark in the card's footer: a checklist icon, `k/n`, and the full line as its title and accessible name (`Verified at <sha> · n/n checks`, `Checks failed at <sha> · k/n checks`, `Checks did not run at <sha>`, or `Not verified at head` when the PR moved on). It sits apart from the status line, so a question does not hide it. Local through `checks/recipe-checks.ts`, which starts the checks by hand, since no PR opens locally.
- `board-filters` keeps `Repository`, `Agent` and `Model` from the filter bar and applies them to the cards. `The agent's default` matches a job with no model. The cards carry no source or claim time, so those filters, and `Stage`, show only in the list. Local.
- `board-live` moves a card between columns as the agent reports stages. Local.
- `board-waiting` puts a job with an open question in `Waiting on you`. Local.
- `board-failed` adds a `Failed` region once a job has failed, and puts the job there. Local, after a stop.
- `board-archived` drops a merged or failed job once the retention task archives it, unless it still has an inbox item. The job page then shows `The job was archived and left the board.`, and after the prune only a summary card (`Its timeline was deleted on …`) with its turns and spend. Not reachable through the page locally: reconcile, which starts `retention`, is not registered, so `checks/retention.ts` calls the task function with a future `at` and settles the kept-sandbox wake by hand.

## How to get to it (user POV)

- Click `Jobs` in the sidebar, then `Board` in the `Layout` switch in the header. The switch writes `view=board` to the URL; `List` removes it. Home (`/`) lists the jobs that need the owner and the running ones instead ([Home](./home.md)).

## Driving it with Playwright

Preconditions:

- Baseline from the README.

- **Columns.** `getByRole("region", { name: "Board" })` holds one region per stage name above. On an empty database each reads `0`.
- **Live move.** Keep `/jobs?view=board` open in one page, and file a job from a second page in the same context. The card appears in `Queued`, then moves to `Implementing` and `Verifying` with no reload. The console logs `[board] <key> → <stage> receive − stage_at = <n> ms` for each move.
- **Card.** `li[data-job="<id>"]` holds `getByRole("link", { name: "Open <title>" })`, which points at `/jobs/<encoded id>`, and the card shows `ski043/marshal-factory-demo`, the job key and the agent chip `Claude Code · Default`. Clicking it adds `job=<id>` to the URL and opens `getByRole("complementary", { name: "Job" })`.
- **Proof.** `db.sh jobs` lists the same stage as the column that holds the card.

## Gotchas

- The live status in the footer band of every dashboard page reads `Connecting` for a moment after a navigation. Wait for `Live` before you count on a live move.
- `PR · CI` and `Merged` stay empty locally, because no PR ever opens.
- The `Failed` region exists only while a failed job is on the board. On an empty database there are eight regions, not nine, and each is a strip.
- `/jobs` opens the list by default. Go to `/jobs?view=board` for the cards.
