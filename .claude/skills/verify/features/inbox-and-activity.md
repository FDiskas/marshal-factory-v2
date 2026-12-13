# Inbox and activity

The Inbox lists the jobs that need a person, most urgent first: questions, PRs to review, failed jobs and failed reverts. Items sit under one section per kind (`Questions`, `Revert failed`, `Review`, `Interrupted`, `Idle holds`, `Failed`), each header with a count. A row is one line: kind icon, the title as a link to the job, the repo, a short reason chip (`Needs answer`, `Stopped`, `Setup failed` and so on) and the age. The actions and the full explanation appear only when the row is expanded, one row at a time. The Activity page lists what people did, newest first, with a link to each job.

## Sub-features

- `away-digest` is the `While you were away` button in the sidebar footer (a history icon with a blue dot; on the collapsed rail it sits above `Expand sidebar`). It shows only when, since the last visit, a job merged or failed, a PR opened, or the `Needs you` count changed; spend alone never shows it. Its popover (region `Since you were away`) lists only the rows that moved: `Needs you` (to `/inbox`), `Merged` and `Failed` (to `/jobs?stage=merged` and `?stage=failed`), `Open PRs` (to `/jobs`) and `Model spend` (to `/spend`, only when a priced turn added some), each with the devl since-you-left trend line and change chip. `Mark seen` makes now the baseline. The baseline lives in localStorage under `factory:visits`: a tab out of sight for 30 minutes or more starts a new visit, so a reload keeps the digest. The pure parts are `away.ts` in `apps/web/src/components/shell/`. Local: seed `factory:visits` with an old baseline, as `left` and `baseline`, before the page loads.
- `inbox-empty` shows `Inbox zero` and `Nothing needs you` under a small box-drawing tray when no job needs a person. Local.
- `inbox-keys` moves a cursor with J and K (or the arrows), expands the active row with Enter, opens its job with a second Enter, and collapses with Esc. The footer shows the hints. Local.
- `inbox-question` lists the factory's question with `Your answer` and `Send answer`. Local: every local job asks one after turn 1, because its PR cannot open.
- `inbox-answer` starts a follow-up turn that resumes the agent's session. Local.
- `inbox-failed` lists a failed job with its reason, `Dismiss` and `Retry job`. Local, after a stop. A job whose repository setup failed reads `The repository's setup failed: <step> (exit <code>).` Local, through `checks/recipe-setup.ts`.
- `inbox-review` lists a PR to review with approve and request changes, and `inbox-revert` lists a failed revert. Render only, because local jobs never open a PR.
- `activity-filed` lists `octocat filed <title>` after a job is submitted. Local.
- `activity-actions` lists `octocat stopped <title>` and the other intents a person records. Local for any press the page accepts.

## How to get to it (user POV)

- Choose `Inbox` or `Activity` in the sidebar.
- On `/inbox`, click a row outside its title, or press Enter on the cursor row, to expand it.
- Choose the `Activity` tab on a job page for that job's entries.

## Driving it with Playwright

Preconditions:

- Baseline from the README, plus one job filed by the new-job recipe.

- **Empty inbox.** Before any job finishes a turn, open `/inbox`. `getByRole("region", { name: "Inbox items" })` reads `Nothing needs you`.
- **Expand.** Every action and explanation sits in the expanded row. Click `getByRole("button", { name: "Details for" })` inside the item first. The listitem then has `data-expanded` and the button `aria-expanded="true"`.
- **Question.** After turn 1 ends, the item sits under `Questions` with the chip `Needs answer`. Expanded, `getByRole("region", { name: "Question" })` appears inside it. Its text starts with `No PR: the turn ran in a scratch workspace`.
- **Answer.** Fill `getByRole("textbox", { name: "Your answer" })` and click `Send answer`. The job page shows `Turn 2 started`, then `Resumed session <id>.`, and the item leaves the Inbox.
- **Failed.** After a stop, the item sits under `Failed` with the chip `Stopped`. Expanded, its banner reads the last turn's outcome (`Interrupted.` after takeover.ts) and it holds `Dismiss` and a `Retry job` form.
- **Keyboard.** Press `j`: the first row gets `aria-current="true"` and the blue cursor bar. `Enter` expands it, `Escape` collapses it.
- **Activity.** Open `/activity`. `getByRole("list", { name: "Activity" })` has a listitem `octocat filed` with `getByRole("link", { name: <title> })` pointing at the job page.
- **After a stop.** Stop the job (see [Job controls](./job-controls.md)). A new first listitem reads `octocat stopped` with the same link.
- **Proof.** Every activity entry matches a stored human event: `db.sh sql "select type, payload->>'by' from events where payload ? 'by' order by seq"`.

## Gotchas

- Every local job asks the same question. Scope to your job's item: `getByRole("listitem").filter({ has: getByRole("link", { name: <title> }) })`.
- A collapsed row holds no form, banner or button other than `Details for <title>`. Expanding another row collapses the first, so expand again after a reload.
- The repo column hides below about 576 px of list width and the reason chip below 320 px. The text is still in the DOM, so `filter({ hasText: <repo> })` works at any width.
- The inbox is computed from the board's cards, not stored. An item appears only when a job's projection holds a question, an open PR or a failure.
- The Activity list is live. Wait for the entry rather than reloading.
