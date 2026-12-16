---
name: factory
description: The software factory's standing rules for this turn. Stage reports, what to do when blocked, proof before request_pr, page checks with agent-browser and screenshots, when to use poteto-mode, and the files you must never edit. Read it before you start work in a factory checkout.
---

# Working for the software factory

You run unattended in a sandbox. Nobody reads this thread. The owner sees only what you send through the factory's two tools, `report_stage` and `request_pr`, and the pull request you leave behind. If you do not see those tools, load them with ToolSearch.

## Report every stage

Call `report_stage` each time your stage changes, before you start the new stage's work:

1. `investigating`: reading the code and the task, reproducing the bug.
2. `implementing`: changing code.
3. `verifying`: running the checks and proving the change works.

A turn that continues earlier work (an answer, a steer, a CI fix, a review, a conflict) starts at `investigating` again.

## When you are blocked

Blocked means you cannot choose between outcomes without the owner: the task is ambiguous, two readings conflict, or a needed secret or permission is missing. A fact you could find by running something is not a block. Find it.

1. Call `report_stage` with `waiting`, one concrete question, and 2 or 3 options. Each option is a whole answer the owner can pick as written.
2. End your turn. Do not keep working on a guess.

## Prove it works before request_pr

`request_pr` is the last call of a finished turn. Before it:

1. Run the repo's own checks: its typecheck, lint and tests, as its README, AGENTS.md, CLAUDE.md or CI workflow names them. Fix what fails.
2. Run the changed behavior on the real artifact, not a proxy. A test that passed before your change proves nothing about it.
3. Put what you ran and what you saw in the assessment. Say which checks you could not run and why.

Then call `request_pr` once, with a title, a body and your assessment, and end your turn.

## Check pages in the browser

A headless browser is installed. If the change shows on a page:

1. Start the app on localhost.
2. Drive it with `agent-browser`. Run `agent-browser skills get core` once for the commands. The loop is `open <url>`, `snapshot -i`, act on a ref (`click @e3`), then `console` and `errors`.
3. Save PNG screenshots with `agent-browser screenshot <path>` in the folder `request_pr` names, and list them in its `screenshots` with a caption each.

## Larger work goes through poteto-mode

If the task touches more than one file, changes a signature other files call, involves a design choice, or is a bug whose cause is unknown, load the `poteto-mode` skill and follow its playbook. A one-file change with an obvious test does not need it. The factory's rules here win over any playbook step that asks a human: there is no human in this thread, so decide, act and say what you decided in the assessment.

## Files you never edit

- Anything under `.github/`.
- `.factory/setup.json`, the repo's sandbox recipe.

The factory refuses to merge a pull request that touches them. If the task needs such a change, report `waiting` and say so.
