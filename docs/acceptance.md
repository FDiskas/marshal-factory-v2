# Acceptance

This doc says how to prove [PRD §9](../prd.md#9-acceptance-what-rock-solid-means) on the deployed factory. Each section names one §9 item, how to run it, what it spends, and what counts as a pass.

The acceptance kit in `apps/workflows/scripts/acceptance/` runs most items. It starts jobs and reads their state through the operator tasks on the `factory-workflows` service (`smokeTurn`, `jobState`, `smokeControl`, `smokeTakeover`, `smokeCommand`, `smokeAnswer`). It reads the demo repo through the GitHub REST API and never writes to it. Every scenario is a table of steps in `scenarios.ts`, and one runner executes the table.

## Run the kit

```sh
bun apps/workflows/scripts/acceptance/cli.ts list
bun apps/workflows/scripts/acceptance/cli.ts run harnesses takeover revert --dry-run
bun apps/workflows/scripts/acceptance/cli.ts run harnesses --i-understand-this-costs-money
bun apps/workflows/scripts/acceptance/cli.ts resume --state acceptance-state.json --i-understand-this-costs-money
```

- `--dry-run` prints each scenario's steps and calls nothing. It reads no secret and builds no client.
- A live run refuses to start without `--i-understand-this-costs-money`.
- `--local` runs against the disposable local factory from the [verify skill](../.claude/skills/verify/SKILL.md). Load `.verify/current/env` first. Locally a turn ends at `waiting`, because the scratch workspace has no GitHub remote, so combine `--local` with `--stop-after N` to stop before the first GitHub step.
- `--deadline 330m` caps the whole run, and `--poll 30s` sets how often the kit reads `jobState`.
- `--wait 1m` replaces the length of every park step. Use it to run a long wait in minutes.
- `--state <file>` saves where the run is after each job starts and at each park. A scenario that parks runs alone when you pass `--state`.
- `resume --state <file>` loads a saved state and goes on from the next step with the same jobs. It takes the same options as `run`. With `--dry-run` it prints the steps that are left and calls nothing.
- A failed read of `jobState`, a command, or GitHub is retried 3 times with backoff before it counts. Inside a step's wait window the kit keeps polling after that. A one-shot check fails with `read failed 3 times`, which is a read error and not an unmet expectation.
- The kit exits 0 when every scenario passed, 1 when one failed, and 2 for a usage error or a refused gate. A failure line names the step, the job, its last stage, and the expectation that did not hold.
- A park sleeps in the same run only when its end, plus the time the steps after it need, comes before the run deadline. The steps after it need the sum of their `within` windows, and at least 5 minutes.
- The kit exits 3 when a park does not fit. It saves the state first and prints the resume time in a `PARK` line.
- `resume` exits 75 under the same rule, when the park ends too late for the remaining steps before this run's deadline. Otherwise it sleeps until the park ends.
- The kit saves the question id and a request id before it sends an answer. If the answer was recorded but its result was lost, `resume` sends the same answer again, and the factory's `already_answered` reply with the same answer counts as success.

The GitHub workflow `.github/workflows/acceptance.yml` runs the same command. Start it from the Actions tab with **Run workflow**. Pick the scenarios, and clear **dry_run** for a live run. Two runs never overlap.

## Secrets and variables

Add these in the factory repo under **Settings**, **Secrets and variables**, **Actions**.

| Name | Kind | What it is | Scope |
|---|---|---|---|
| `ACCEPTANCE_RENDER_API_KEY` | Secret | A Render API key for the account that runs the factory. The kit uses it to start operator tasks and to look up the workflow slug. | Render API keys have no scopes and reach every service in the account. Create a key used only for acceptance, so you can revoke it alone. |
| `ACCEPTANCE_GITHUB_TOKEN` | Secret | A fine-grained personal access token that reads the demo repo. The demo repo is private, so the kit cannot read it without one. | Repository access: only the demo repo. Permissions: Contents read, Pull requests read, Metadata read. Nothing writes. |
| `ACCEPTANCE_ENABLED` | Variable | Set it to `true` to allow live runs. While it is unset, every live job is skipped. | |
| `ACCEPTANCE_REPO` | Variable | The demo repo as `owner/name`. Optional. The default is `ski043/marshal-factory-demo`. | |
| `FACTORY_WORKFLOW_SLUG` | Variable | The slug of `factory-workflows`. Optional. Without it, the kit finds the slug by the service name. | |
| `ACCEPTANCE_NIGHTLY` | Variable | Set it to `true` to run the nightly schedule. Optional, and it also needs `ACCEPTANCE_ENABLED`. | |
| `ACCEPTANCE_NIGHTLY_SCENARIOS` | Variable | The scenarios the nightly run starts, separated by spaces. Optional. The default is `harnesses`. | |

A dry run from **Run workflow** needs none of these.

## Demo repo preconditions

Do these once. The kit checks the fixture workflow and fails with a message that points here if it is missing. It cannot check the other preconditions, so a missing one shows up as a job that does not reach `merged` before its deadline.

1. The GitHub App is installed on the demo repo, and the repo is added and enabled on **Repositories**.
2. The repo's recipe is merged, so its onboarding is `Ready.` on **Repositories**.
3. The repo's policy on **Repositories** has **Autonomy** set to `Auto` and **Require Bugbot review** off. The factory merges on its own only at `Auto`.
4. The repo has a pull request CI check that passes on a one-line change. Without CI the factory hands the PR to a human (`No CI ran on this repo`).
5. **Connect** has a working credential for each harness: Claude, Codex, Cursor and Grok. A harness with no credential fails its job with `failed_not_connected`.
6. **Settings** allows at least 4 running jobs. With the default of 3, the fourth harness job waits for a free slot and the run takes longer.
7. The fixture workflow below is on the default branch.

### Fixture workflow for the revert check

Commit this file to the demo repo as `.github/workflows/acceptance-main-guard.yml`:

```yaml
name: acceptance-main-guard

on:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  main-guard:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4.4.0
      - name: Fail when the acceptance sentinel is on main
        run: test ! -e ACCEPTANCE_BREAK_MAIN
```

It runs only on a push to `main`, so a pull request that adds the sentinel passes its own checks and merges. After the merge, `main-guard` fails on `main`. It passed on the commit before the merge, so the factory's post-merge watch (`packages/core/src/watch.ts`) treats the merge as the cause and reverts it. The commit that adds this file runs the guard once, which gives the next merge a passing parent to compare against.

## §9.1 Crash suite

The kit does not run this item yet. Run one point by hand: start a job with `smokeTurn` and a `crashAt` point, then compare the turn's log with its stream with `auditTurn`. The verify skill's Production checks section shows the commands. `apps/workflows/src/crash-suite.test.ts` runs every crash point in-process under `bun test`.

## §9.2 Webhook chaos

A test in the normal CI suite covers this item. It runs under `bun test` with no Render account and no spend, and covers duplicate, out-of-order and missing GitHub deliveries.

## §9.3 All four harnesses

```sh
bun apps/workflows/scripts/acceptance/cli.ts run harnesses --i-understand-this-costs-money
```

The scenario starts one job per harness. Each job adds one line to its own file, `acceptance/<harness>.md`, so the four PRs never conflict.

- **Cost.** Four small jobs: one sandbox each for the length of its job, and the model tokens of a one-line change. The **Spend** page shows the real amount after the run.
- **Time.** About 30 to 60 minutes. Each merge waits up to 90 minutes.
- **Pass.** Every job's stage is `merged` and its PR is merged on GitHub. No job has a second PR on the same branch, a second factory comment on its PR, or a second merged PR. A factory comment is one written by a GitHub App bot that carries the job's marker, so a person who quotes the marker does not count.

## §9.4 Wait and resume

The `wait-resume` scenario starts a job whose prompt makes the agent ask one question before it writes anything. The agent asks with the `report_stage` tool, at stage `waiting`, with the options `alpha` and `beta`. The kit checks that the question is open, parks for 24 hours, and answers with the text `alpha`. It answers with text and not an option, because the question the local factory asks has no options. It then checks that the answer turn runs the same agent session as the turn that asked, and that the job merges.

The kit finds the answer turn as the latest turn of kind `answer` in `jobState`. The turn just before it asked the question. The check passes when both turns have the same non-null `sessionId` and the answer turn has `resumed: true`.

**Run it locally.** Start the local factory from the verify skill and load `.verify/current/env`. Locally the first turn always ends at `waiting` with a question, and no job merges, so stop after step 5.

```sh
bun apps/workflows/scripts/acceptance/cli.ts run wait-resume --local --wait 1m --stop-after 5
```

To try a split run locally, give the park more time than the deadline. The first command exits 3. A `resume` before the park ends exits 75, and a `resume` after it passes.

```sh
bun apps/workflows/scripts/acceptance/cli.ts run wait-resume --local --wait 3m --deadline 1m --state wait.json --stop-after 5
bun apps/workflows/scripts/acceptance/cli.ts resume --state wait.json --local --stop-after 5
```

**Run it in CI.** A GitHub job runs for at most 6 hours, so the 24-hour wait spans two runs.

1. Start **Acceptance** with **Run workflow**. Set **scenarios** to `wait-resume` and clear **dry_run**. The run starts the job, sees the question, and parks. It saves `acceptance-state.json` as the artifact `acceptance-state` and succeeds with a notice that names its run id.
2. After 24 hours, start **Acceptance** again with **resume_from** set to that run id. The run downloads the state, answers the question, and waits for the merge.
3. If the second run starts too early, it succeeds with a notice and saves the state again. Start a third run later with **resume_from** set to the second run's id.

The artifact is kept for 7 days, so resume within that time.

- **Cost.** One small job. The sandbox suspends after 15 idle minutes, so the wait costs almost nothing. The answer starts one more turn in the same sandbox.
- **Time.** 24 hours of waiting, plus about 30 to 60 minutes of work across both runs.
- **Pass.** The question opens within 30 minutes. After the answer, the answer turn has the same `sessionId` as the turn that asked and `resumed: true` within 30 minutes. The job reaches `merged` with its PR merged on GitHub, and nothing is duplicated.

## §9.5 Takeover

```sh
bun apps/workflows/scripts/acceptance/cli.ts run takeover --i-understand-this-costs-money
```

The scenario steers the live turn, takes the job over as the owner, runs `git status --short` in the sandbox, hands the job back, and waits for the merge.

- **Cost.** One small job, plus one command in its sandbox.
- **Time.** About 30 to 60 minutes.
- **Pass.** The steer is applied, the take over and hand back are accepted, the command exits 0, the job reaches `merged` with its PR merged on GitHub, and nothing is duplicated.

## §9.6 Revert

```sh
bun apps/workflows/scripts/acceptance/cli.ts run revert --i-understand-this-costs-money
```

The scenario first checks that the fixture workflow is on the default branch and that `ACCEPTANCE_BREAK_MAIN` is not. It then files a job that adds `ACCEPTANCE_BREAK_MAIN` at the repo root.

If an earlier run left `ACCEPTANCE_BREAK_MAIN` on the default branch, for example because the revert never merged, `main` is already red and the factory cannot revert a new merge. The scenario fails at step 1 and starts no job. Delete the file on the default branch of the demo repo, wait for `acceptance-main-guard` to pass on `main`, and run the scenario again.

- **Cost.** One small job. The revert PR is the factory's own and needs no sandbox.
- **Time.** About 30 to 60 minutes for the merge, then up to 1 hour of post-merge watch. The revert usually follows within minutes of the guard failing.
- **Pass.** The job's PR merges, exactly one factory revert PR for it exists and is merged, `ACCEPTANCE_BREAK_MAIN` is gone from the default branch within 5 minutes of the revert, and nothing is duplicated.

## §9.7 Fresh deploy

This item is a timed, manual run by the owner, because it starts from a Render account with nothing on it. It uses only the browser.

**Before you start the clock**

1. Use a Render account that has never held this factory, and a GitHub account you control.
2. Create a Render API key in Render account settings.
3. Create a GitHub OAuth app with Homepage URL `https://example.com` and callback URL `https://example.com/api/auth/callback/github`. Copy its client ID and generate a client secret.
4. Have an Anthropic API key ready, or a credential for another harness.
5. Have a test repo on that GitHub account with a pull request CI check.

**Timed run.** Start a stopwatch at step 6. Each step records a time when it says so.

6. Open the README on GitHub and click **Deploy to Render**. Record T0.
7. Check that Render asks for exactly five values, once each: `RENDER_API_KEY`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `FACTORY_OWNER_GITHUB_LOGIN` and `ANTHROPIC_API_KEY`. No field asks for a URL or a repo.
8. Click **Deploy Blueprint**. Check that Render creates `factory-db`, `factory-web`, `factory-workflows` and `factory-reconcile`, and no Key Value instance.
9. When `factory-web` is **Live**, record T1 and copy its URL.
10. Open `factory-workflows`, then **Environment**. Check that `RENDER_API_KEY` comes from `factory-web` and that you typed nothing there.
11. On GitHub, set the OAuth app's Homepage URL to the dashboard URL and its callback URL to `<URL>/api/auth/callback/github`.
12. Open the dashboard URL and sign in with GitHub as the owner. Record T2.
13. Open **Setup** in the header and follow it. On **GitHub App**, create the App, install it on the test repo, and click **Configure webhook**. The page shows the webhook secret as stored. If it does not, read the `factory-workflows` logs.
14. On the dashboard home, check that the **Base sandbox snapshot** card leaves **Not started** within about 2 minutes of the first deploy and reaches **Ready**. Record T3.
15. Open **Repositories** and click **Add** next to the test repo. The factory reads the repo. If it has no recipe, the factory files an onboarding job that writes one.
16. File a job for the test repo with the form on the dashboard home. When its timeline shows the first live agent event, record T4.

**Pass criteria**

- T4 minus T0 is 15 minutes or less.
- No step used a CLI or a terminal.
- You typed each value into Render once, and nothing into `factory-workflows` or `factory-reconcile`.
- The job reached a running turn with no `no_snapshot` failure.

**Record.** Note T0 to T4, the build time of each service, the snapshot build time (T3 minus T1), and any step that needed a retry. If the run takes longer than 15 minutes, look at T3 minus T1 first, because the snapshot build installs four agent CLIs.

**Owner checklist**

- [ ] The factory repo is public, so the Deploy button works.
- [ ] A fresh Render account, a GitHub account, and a test repo with CI are ready.
- [ ] The OAuth app exists with placeholder URLs.
- [ ] A stopwatch runs from step 6.
- [ ] T0 to T4 and the pass criteria are written down with the date and the factory commit.
