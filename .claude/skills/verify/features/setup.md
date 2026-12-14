# Setup checklist

`/setup` lists the eight deploy steps in order and marks each one done or left from the factory's own state. A step left carries a button that names its action (`Add passkey`, `Create GitHub App`, …) and links to the page that does it; the first required step left is the next one, with `data-next`, `aria-current="step"`, an accent row and the primary button. A done step links back by its title. `nextSetupStep` in `packages/core/src/setup.ts` picks the next step, and Home can use it too. A Linear or Slack step that is saved but being checked or refused shows a `Checking` or `Failed` badge. While a required step is left, the sidebar has a `Setup` link and, above the account menu, a one-line `Setup N/M` row with a thin progress line. `setupChecklist` in `packages/core/src/setup.ts` maps the facts that `loadSetupFacts` in `packages/db/src/setup.ts` reads to the steps.

## Sub-features

- `setup-steps` shows each step as an `li` with `data-step` (`sign_in`, `passkey`, `github_app`, `install_app`, `provider`, `base_snapshot`, `repo`, `first_job`) and `data-state` (`done`, `todo`). Required steps come first, then the optional ones under their own heading. The paragraph above them carries `data-setup-remaining`. Local, with seeded rows for the GitHub App, the webhook and failed base snapshots.
- `setup-passkey` is the `Add a passkey` step, the next one on a fresh run. Its `Add passkey` button links to `/settings/account` and turns done once the owner adds a passkey there. Local, with a Chrome virtual authenticator.
- `setup-row` is that sidebar row, a link named `N of M steps set up, open the checklist` (`[data-setup-card]`). `Hide setup progress`, shown on hover or focus and always on touch, hides it until the progress changes: it stores `N/M` under `factory:setup-hidden` in localStorage. The collapsed rail leaves it out. Local.
- `setup-nav` is the sidebar `Setup` link. It leaves the sidebar once no required step is left; Settings, Integrations then links the checklist. Local.

How each step decides done:

| Step | Done when |
|---|---|
| `sign_in` | Always, because the page is owner-only. |
| `passkey` | The signed-in owner has a `passkeys` row. The step links to `/settings/account`. |
| `github_app` | A `github_app` row exists. |
| `install_app` | The App's sealed secrets hold a webhook secret, which Configure webhook stores once GitHub accepted it. |
| `provider` | A `connections` row exists, or `ANTHROPIC_API_KEY` is set on the web service. |
| `base_snapshot` | `Wait for the base Render sandbox snapshot`. `newestBaseSnapshotOverview` is ready. The detail names the phase otherwise: not started, building, failed or exhausted. |
| `repo` | An enabled `repos` row exists. |
| `first_job` | A `jobs` row exists. |

## How to get to it (user POV)

- Click `Setup` or the `Setup N/M` row in the sidebar, or `Open the setup checklist` under Settings, Integrations.

## Driving it with Playwright

Preconditions:

- A fresh run. The check refuses a database that already holds a GitHub App, a job or a base snapshot row.

```sh
bun .claude/skills/verify/checks/setup.ts
```

The check reads every step's `data-state` at each stage and compares the whole map.

1. Fresh: the sidebar shows the `Finish setup` card, and a click opens `/setup`. `provider` and `repo` are done already, because `up.sh` sets `ANTHROPIC_API_KEY` and `FACTORY_DEMO_REPO`.
2. The next step is `passkey`, and its `Add passkey` link opens `/settings/account`. With a virtual authenticator attached, `Add passkey` creates a `passkeys` row and `passkey` turns done.
3. A seeded failed base snapshot row: `base_snapshot` stays `todo` with `The last build failed`.
4. A job filed through the home form: `first_job` is done, and `base_snapshot` turns done once the local workflows server seeds its ready row.
5. A seeded GitHub App and webhook secret: every step is done, `data-setup-remaining` is 0, and the sidebar card is gone.
6. Removing the passkey on `/settings/account` turns `passkey` back to `todo`. The check leaves no passkey behind, so `checks/passkey.ts` still starts from an empty account.

## Gotchas

- The GitHub App, the webhook secret and the failed base snapshot are seeded rows, because the local factory has no GitHub and no `buildBaseSnapshot` task. Report those states as proven from seeded rows. The App's installation itself is not stored anywhere, so the page counts the stored webhook secret as the step's proof.
- The `provider` step without `ANTHROPIC_API_KEY` is covered by `packages/core/src/setup.test.ts` only, because `up.sh` always sets the key.
