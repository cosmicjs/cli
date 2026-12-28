# Cosmic CLI

[![npm version](https://img.shields.io/npm/v/@cosmicjs/cli.svg)](https://www.npmjs.com/package/@cosmicjs/cli)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Command-line interface for [Cosmic](https://www.cosmicjs.com). Create a project, manage content, and hand the customer a dashboard or payment link.

Full command list: [docs/CLI_REFERENCE.md](docs/CLI_REFERENCE.md). Contributor notes: [CONTRIBUTING.md](CONTRIBUTING.md).

## Installation

```bash
npm install -g @cosmicjs/cli
# or
bun add -g @cosmicjs/cli
```

Requires Node.js 18 or later. Confirm with `cosmic --version`.

## Which are you?

### No Cosmic account

Sign up as an agent. Cosmic emails the human a 6-digit claim code. The CLI is already on the new bucket.

```bash
cosmic agent-signup --email tony@example.com --project "Recipe Blog" --agent-id my-agent --json
cosmic types list --json
cosmic objects list --json
```

When the human pastes the code:

```bash
cosmic agent-verify 123456 --json
```

The JSON includes `dashboard_url` for the human to open. Unclaimed projects are deleted after 14 days.

### Existing project

Use a [project API token](https://www.cosmicjs.com/docs/api/authentication#project-api-tokens) for content work:

```bash
export COSMIC_PROJECT_TOKEN=cos_YOUR_PROJECT_TOKEN
export COSMIC_BUCKET_SLUG=my-bucket

cosmic types list --json
cosmic objects list --type posts --json
cosmic objects create --type posts --title "Draft from CI" --status draft --json
```

Account commands such as deploys, billing, and team need an [Account Token](https://app.cosmicjs.com/account/api-tokens) or `cosmic login`.

### Need to upgrade, buy tokens, or add an add-on

```bash
cosmic login --token cos_YOUR_ACCOUNT_TOKEN
cosmic cd PROJECT_ID
cosmic upgrade team --json
```

`--json` returns a Stripe `payment_url`. Send that link to the account owner. Then run the `check_command` from the same JSON, or `cosmic billing payment <id> --wait --json`.

The same link flow works for `cosmic billing buy-tokens --json` and `cosmic billing addons subscribe --link --json`.

## Create a project and list its types

```bash
cosmic login --token cos_YOUR_ACCOUNT_TOKEN
cosmic projects create --title "Recipe Blog" --prompt "A recipe blog with recipes, categories, and authors" --json
cosmic types list --json
```

`--title` skips the prompts. `--prompt` is saved on the project. Create switches the CLI to the new project, so `types list` and `repos list` run against it. Build the model with `cosmic types create`, or with `cosmic content -p "..."`.

To deploy an existing repository:

```bash
cosmic repos list --json
cosmic deploy start REPOSITORY_ID --watch --yes
```

`deploy start` needs the repository ID from `repos list`. `--yes` approves the deploy without a prompt.

## Authentication

| Who | How | What it can do |
|---|---|---|
| Human at a terminal | `cosmic login` | Opens the browser. `--password-login` still asks for email and password |
| Script or CI, account work | `cosmic login --token cos_...` or `COSMIC_TOKEN` | Account Token scopes |
| Agent or CI, content work | `COSMIC_PROJECT_TOKEN` and `COSMIC_BUCKET_SLUG` | The token's bucket, actions, and types |
| Quick bucket access | `cosmic use --bucket=SLUG --read-key=... --write-key=...` | Objects, types, media, and AI in that bucket |

`cosmic whoami` shows the current login. `cosmic logout` clears it.

## Recipes

**Launch a blog**

```bash
cosmic agent-signup --email tony@example.com --project "Recipe Blog" --agent-id my-agent --json
cosmic types create --title Posts --slug posts --json
cosmic objects create --type posts --title "Hello" --status draft --json
```

Give the human the `dashboard_url` from `cosmic agent-verify --json`.

**Add a field and backfill it**

```bash
cosmic types get posts --json
cosmic types update posts --add-metafields '[{"key":"reading_time","title":"Reading Time","type":"number"}]' --json
cosmic objects list --type posts --json
cosmic objects update OBJECT_ID --metadata '{"reading_time":4}' --json
```

Read the type schema before writing objects.

**Draft changes for review**

```bash
cosmic objects save-draft OBJECT_ID --title "New title" --json
```

The published object stays live until someone publishes the draft.

**Invite a teammate**

```bash
cosmic team list --json
cosmic team add editor@example.com --role user --bucket-role editor --json
cosmic team add writer@example.com --role user --bucket-role contributor --object-types posts --draft-only --json
```

`--role user` needs `--bucket-role`. The current bucket is used unless you pass `--bucket`. Admin and manager invites only need `--role`.

**Hit a limit and get a payment link**

```bash
cosmic upgrade team --json
```

Name the plan. With `--json` and no plan name, the command exits 1 and lists the plans. Send `payment_url` to the account owner.

## Scripts and agents

Data and mutation commands accept `--json`. Failures print `{"error":{"message","code","status"}}` and exit 1. Interactive commands such as `chat`, `content`, `build`, `login`, and `use` do not.

`--yes` approves the action you asked for. It does not fill in missing values.

Pass flags instead of relying on prompts. `cosmic models --json` lists current AI models.

## Command map

| Area | Commands |
|---|---|
| Signup | `agent-signup`, `agent-verify`, `agent-status`, `agent-use`, `agent-keys` |
| Account | `login`, `logout`, `whoami`, `signup` |
| Context | `use`, `projects`, `workspaces`, `ls`, `cd`, `pwd`, `context` |
| Content | `objects`, `types`, `media`, `ai` |
| Publish | `repos`, `deploy`, `domains` |
| Automate | `agents`, `workflows`, `webhooks`, `automate` |
| People | `team` |
| Pay | `upgrade`, `billing` |
| Analytics | `insights` |
| Other | `api`, `token`, `run`, `chat`, `content`, `build`, `update`, `shell` |

`cosmic api METHOD /path` calls any dashboard API route. Details for every command are in [docs/CLI_REFERENCE.md](docs/CLI_REFERENCE.md).

## Support

- [Cosmic Documentation](https://www.cosmicjs.com/docs)
- [Full CLI Reference](docs/CLI_REFERENCE.md)
- [Discord](https://discord.gg/MSCwQ7D6Mg)
- [GitHub Issues](https://github.com/cosmicjs/cli/issues)

## License

MIT
