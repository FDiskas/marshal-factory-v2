# Job diff and review

The Diff tab on a job page reads the attempt's work tree against its base through the Lens and shows it as a code review. The owner walks the changed files in a tree, marks each one viewed, and comments on lines. The comments stay as drafts in the browser until the owner sends them, with a summary, as one `Request changes` message. That message is the same steer the job page's message box sends. When the merge is offered, the review also holds `Merge`.

## Sub-features

- `diff-read` reads the work tree when the tab opens and on `Refresh`, never on a timer or a feed event. Local: the dashboard's Lens execs in the local workflow server's sandbox directories when `RENDER_USE_LOCAL_DEV=true`.
- `diff-tree` lists the changed files by folder, with a status icon, `+`/`−` counts, a comment count, and a check once viewed. Local.
- `diff-viewed` folds a file when its `Viewed` box is ticked and fills `<n> of <m> viewed`. Viewed state lives in memory and resets on reload. Local.
- `diff-layout` switches `Split` and `Unified`, remembered in `localStorage` (`factory.diff.layout`). Below 640 px of width the tab shows unified and hides the switch. Local.
- `diff-lines` numbers lines from each `@@` header and marks the changed words of a deleted line and the added line that replaced it. Local for numbering. Word marks need a tracked file in the base, which the local scratch repo does not have, so they are proven by `review/code-review.test.tsx`.
- `diff-comment` opens a comment on a line from its number, or from `C` on a focused number. Drafts persist in `localStorage` under `factory.review.<job>.<base>`. When the browser refuses to store them, the toolbar reads `This browser will not store drafts. They last until you leave the page.` Local; the refusal is proven by `review/code-review.test.tsx`.
- `diff-gone` flags a draft whose line is no longer in the diff with `Line no longer in the diff, so it is not sent` in the review and leaves it out of the message. Proven by `review/code-review.test.tsx`, because the local agent never moves a line.
- `diff-request-changes` composes one message (summary, then `path:line`, the quoted line and the comment per draft), cut to 4,000 characters with a notice, and submits it through `controlJob` as `action: "message"`. A send clears only the drafts the message carried. Local up to delivery, as for `ctl-steer` in [Job controls](./job-controls.md).
- `diff-merge` shows the job page's `Merge` button inside the review when the merge is offered. Render only, because the local factory opens no PR.

## How to get to it (user POV)

- Open a job page and choose the `Diff` tab, or open `/jobs/<id>?tab=diff`.
- Press `R`, or click `Review`, to open the review popover.

## Driving it with Playwright

Preconditions:

- Baseline from the [README](./README.md). Start the run with `FACTORY_LOCAL_AGENT_DELAY_MS=1500`, so the turn is still running when the review is sent and the message route is `steer`.
- The recorded agent edits nothing. Stand in for its edits by writing files under `$FACTORY_LOCAL_SANDBOX_ROOT/workspace/<job key>/` once `attempts.workspace_path` is set. The stored path is `/workspace/<key>`, and the local Lens maps it to that directory as the driver does.
- `bun .claude/skills/verify/checks/review.ts` runs every step below.

Steps:

- **Read.** Open `?tab=diff`. `getByRole("navigation", { name: "Changed files" })` lists the files, and each file is `getByRole("region", { name: "<path>" })` under `Sandbox output, untrusted`.
- **Viewed.** Click the file's `Viewed` label. The toolbar reads `1 of <m> viewed`, and the file's header button becomes `Expand <path>` with `aria-expanded="false"`.
- **Comment.** Click `Comment on line <n>` (`Comment on removed line <n>` for a deleted line) in the file's region. Fill `getByRole("textbox", { name: "Comment" })` and click `Add comment`, or press `Meta+Enter`. The draft shows under the line with `Draft`, and the tree row gains `1 comment`. Focus a line number and press `c` for the same box.
- **Reload.** After `page.reload()` the drafts are still under their lines.
- **Request changes.** Click `Review`. In `getByRole("form", { name: "Finish your review" })`, fill `Review summary` and click `Request changes`. The toolbar reads `Sent to the agent`, and the drafts are gone.
- **Proof.** `db.sh rows "select payload->>'text' from events where job = '<id>' and type = 'control.requested'"` prints the composed message. `control.delivered` and `control.received` follow for its control id. `db.sh cursors <id>` prints nothing.

## Gotchas

- The popover is a portal outside `main`. Capture `body` while it is open.
- A form posts line breaks as CRLF. `controlJob` turns them back into LF before it checks the 4,000-character limit, so the stored text matches the composed text.
- On a job waiting on its question, `Request changes` is disabled with `The job is waiting on its question. Answer it first.` The local factory parks every job at `waiting` after turn 1, so send the review while turn 1 runs.
- A steer during a running turn starts no new turn. A follow-up turn from `Request changes` needs the `continue` or `send_back` route (a turn that ended on a job not waiting), which the local factory does not reach.
- Drafts are keyed by job and base. A new attempt has a new base and starts with none.
