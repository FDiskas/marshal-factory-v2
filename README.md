# Software Factory V2

**Built on [Render](https://render.com).** Render Sandboxes run every agent, Render Workflows run the pipeline, a Render Web Service hosts the dashboard, a Render Cron Job keeps jobs moving, and Render Postgres holds all state. One Blueprint (`render.yaml`) creates all of it.

Software Factory V2 runs coding agents on your team's tickets and turns each ticket into a pull request. Each job runs in its own Render Sandbox. You watch it live in a dashboard, answer the agent's questions, steer it, or take it over. One team deploys one factory on its own Render account.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/ski043/marshal-factory-v2)

The agents are Claude Code, Codex, Cursor, and Grok Build. Jobs come from the dashboard form, from GitHub and Linear issues, and from Slack. [prd.md](prd.md) describes the product and what is out of scope. [docs/architecture.md](docs/architecture.md) describes how it is built.

## What you need

- A Render account with a payment method. The Blueprint creates a Postgres database, a web service, a Workflow service, and a cron job on paid plans.
- A GitHub account that owns or can install apps on the repositories you want the factory to work on.
- At least one model provider credential:
  - an Anthropic API key or a Claude subscription token, for Claude Code
  - an OpenAI API key or a ChatGPT login, for Codex
  - a Cursor API key or a Cursor login, for Cursor
  - an xAI API key or a Grok login, for Grok Build

You need no command line on your own machine. Every step happens in a browser.

## Deploy your factory

The steps take about 15 minutes. Most of that time is the first build and the sandbox image.

### Collect three values before you deploy

1. Create a Render API key in [Render account settings](https://dashboard.render.com/u/settings#api-keys). The factory uses it to start workflow tasks and sandboxes.
2. Create a GitHub OAuth app at [GitHub developer settings](https://github.com/settings/applications/new). The dashboard uses it for sign-in. You do not know the dashboard URL yet, so enter placeholders:
   - **Homepage URL**: `https://example.com`
   - **Authorization callback URL**: `https://example.com/api/auth/callback/github`
3. Copy the app's **Client ID**. Click **Generate a new client secret** and copy the secret.

### Deploy the Blueprint

1. Click **Deploy to Render** above.
2. Enter the values Render asks for:

   | Variable | Value |
   |---|---|
   | `RENDER_API_KEY` | The Render API key. |
   | `GITHUB_CLIENT_ID` | The OAuth app's client ID. |
   | `GITHUB_CLIENT_SECRET` | The OAuth app's client secret. |
   | `FACTORY_OWNER_GITHUB_LOGIN` | Your GitHub login. Only this account can sign in as the owner. |
   | `ANTHROPIC_API_KEY` | Your Anthropic API key. Leave it empty if you use only Codex, Cursor, or Grok. |

3. Click **Deploy Blueprint**. Render generates the session secret and the encryption key, creates the database, and runs the migrations.
4. Wait until `factory-web` shows **Live**. Copy its URL, such as `https://factory-web-abcd.onrender.com`.

### Point sign-in at your dashboard

GitHub sends the sign-in callback only to the URL registered on the OAuth app. Render picks the dashboard URL when it creates the service, often with a random suffix, and GitHub OAuth apps have no manifest flow and no API. So you can register the real URL only after the first deploy. You do this edit once.

Signing in through the GitHub App instead would not remove this step. The App is private to your account, and GitHub lets only the account that owns a private App authorize it, so the people you invite could not sign in. [Why sign-in keeps its own OAuth app](docs/architecture.md#why-sign-in-keeps-its-own-oauth-app) has the details.

1. Open the OAuth app in [GitHub developer settings](https://github.com/settings/developers).
2. Set **Homepage URL** to the dashboard URL.
3. Set **Authorization callback URL** to the dashboard URL followed by `/api/auth/callback/github`.
4. Click **Update application**.

### Set up the factory in the dashboard

Open **Setup** in the sidebar to follow along. The `/setup` page lists these steps in order, marks each one done from the factory's own state, highlights the next one, and gives each step a button that opens the page that does it. Home shows the next step too until setup is done.

1. Open the dashboard URL and sign in with GitHub as the owner.
2. Open **Settings › Account** and click **Add passkey**. A passkey signs you in when GitHub is unavailable.
3. Open **Setup › GitHub App**. Click **Create GitHub App** and confirm on GitHub.
4. On the same page, click **Install on repositories** and pick the repositories the factory may work on. Then click **Configure webhook**.
5. On GitHub, open the App's settings and tick **Active** under **Webhook**, then save. No API can set this box, so it is the one click you make on GitHub. The GitHub App page lists it under **Remaining steps on GitHub** with a link to the App's settings.
6. Open **Settings › Harnesses** and connect at least one harness with an API key or a subscription sign-in. Claude Code runs on `ANTHROPIC_API_KEY` and needs no step here. To run it on your own login instead, run `claude setup-token` on your machine and paste the token on this page. A saved Claude key or token wins over `ANTHROPIC_API_KEY`.
7. Open **Health** and wait until **Snapshots** shows the base Render sandbox snapshot as **Ready**. The factory starts the build by itself within a minute of the first deploy. If it fails three times in a row, read the error in the Snapshots detail and click **Build again**.
8. Open **Repositories** and click **Add** next to a repository the GitHub App is installed on. Or set `FACTORY_DEMO_REPO` to `owner/name` on `factory-web` in Render, and Render redeploys the service and registers the repository.
9. File your first job with the composer on Home.

The Setup page also lists two optional steps, **Connect Linear** (`/setup/linear`) and **Connect Slack** (`/setup/slack`). Once a repository is registered, adding the `factory` label to one of its GitHub issues files a job too.

### Run the factory

- **Settings › General** sets the default harness, the default model and how many jobs run at once. A repository on **Repositories** can set its own default harness and model and its own cap on running jobs. `FACTORY_MAX_RUNNING_JOBS` only seeds the first value.
- **Health** shows whether webhooks arrive, harnesses are connected, the reconcile task on Render Workflows runs each minute, Render sandboxes have room, and how the base and warm Render sandbox snapshots built. Every signed-in member can open it.
- A merged or failed job is archived 7 days after its last move, once no inbox item is left for it, and leaves the board. An archived job loses its timeline 90 days later and keeps a summary and its spend. Change the windows with `FACTORY_ARCHIVE_AFTER_DAYS` and `FACTORY_RETENTION_DAYS` on `factory-workflows`.

### Back up the encryption key

Render keeps the only copy of `FACTORY_ENCRYPTION_KEY`, in the `factory-shared` environment group. The factory seals provider credentials and the GitHub App's private key with it. Copy the value into a password manager. If the key is lost, every sealed credential is lost with it.

## Develop locally

[AGENTS.md](AGENTS.md) lists the commands, the repo layout, and the rules the code does not show. Start there.

```sh
bun install --frozen-lockfile
bun run typecheck
bun run lint
bun test
```

`bun test` needs Docker. To run the dashboard and the workflows against a disposable local factory, use the [verify skill](.claude/skills/verify/SKILL.md). It needs no Render or GitHub account and calls no model.

`.env.example` lists every environment variable, the service that reads it, and whether it is required.

## License

Software Factory V2 is released under the [MIT License](LICENSE).

Parts of `packages/db`, `packages/sandbox`, and `packages/github` are adapted from [render-examples/software-factory](https://github.com/render-examples/software-factory), under its MIT License. [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) has the details.
