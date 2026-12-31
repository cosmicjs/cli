# @cosmicjs/cli

## 1.27.2

### Patch Changes

- 583a4c1: The CLI assistant knows about the `html` and `datetime` Metafield types, and points to `html` when existing markup should be kept as is.

## 1.27.1

### Patch Changes

- 5dc9a3a: `cosmic agent-signup` now handles signups that a person has to confirm by email, instead of failing on the missing project. It saves the pickup token from that response and sends it on the retry, and it sends the saved agent key when the email matches, because sign-up no longer returns an existing project's keys to a caller who only knows the email. Errors with `--json` include `next_step`, `claim_existing_url`, and `retry_after_seconds`. `cosmic agent-verify` reports the limits the API returns. Agent sessions default to a model the free plan can run, and a premium-model rejection retries with that model.

## 1.27.0

### Minor Changes

- 1da4b01: Add `cosmic insights` to read website traffic, top pages, sources, and custom events for a project.

## 1.26.0

### Minor Changes

- d722698: Let bucket keys create and edit Object Types, upload media, publish objects, and set object thumbnails. A login still uses the dashboard API. If a stored login is rejected after a project is claimed, content commands fall back to the bucket keys. An explicit COSMIC_TOKEN still fails instead of falling back.

## 1.25.2

### Patch Changes

- cfa3261: Fix `team list` so it reads the API `users` array, and send `bucket_roles` when inviting or updating a project user.

## 1.25.1

### Patch Changes

- bed3611: Document the agent signup commands and add keywords so agents can find the CLI.

## 1.25.0

### Minor Changes

- 5649611: `cosmic login` opens the browser and waits for approval. `--password-login` keeps the email and password prompt, with a warning.

## 1.24.0

### Minor Changes

- bee22c0: `cosmic agents create` defaults to a team agent when `--type` is left out. `cosmic automate` creates team agents with capabilities, and builds workflow steps that run saved agents.

## 1.23.0

### Minor Changes

- 5e7e982: Let agents run `cosmic build` without prompts, and fix commands that reported the wrong result.
  - `cosmic build` takes `--repo-name`, `--private`, `--no-deploy`, `--no-repo`, `--output`, and `--with-content`. With `--prompt` and `--yes` it asks nothing and exits when done. If the repository cannot be created, the generated files are saved locally.
  - `cosmic build` checks GitHub access and the repository name before it generates the app.
  - `cosmic workflows create` and `add-step` run a team agent by ID. `--schedule-type` takes `manual`, `scheduled`, or `event`.
  - `cosmic agents approve` runs the operations and reports which ones failed.
  - `cosmic workflows executions` lists executions again.
  - AI commands show the real reason for a plan error instead of always saying tokens ran out.
  - `cosmic objects create` and `update` take `--trigger-webhook`.
  - `cosmic use --bucket <slug>` works with a login alone and selects the bucket's project. Logging in again keeps the bucket keys, and login follows `COSMIC_API_ENV`.

## 1.22.0

### Minor Changes

- 618272c: Make project creation and agent setup runnable from flags, hide duplicate commands, and shorten the README for agents.

## 1.21.0

### Minor Changes

- 2814f30: Add --json to commands that return data or change something, include next_step in agent-verify JSON, and say when objects create saved a draft.

## 1.20.0

### Minor Changes

- 385e829: `cosmic agent-verify` now prints a single-use dashboard link. Open it to set a name and password and go straight to the new project.

## 1.19.0

### Minor Changes

- 02ba277: `cosmic upgrade --link` now works when you already have a plan. The link charges the difference until the plan renews, and the plan changes once it is paid. With `--json` and no `--yes`, `cosmic upgrade` returns a link for an existing plan too, instead of asking for confirmation.

## 1.18.1

### Patch Changes

- 891159c: Plan-limit errors now end with the command that lifts the limit, for example `cosmic upgrade` or `cosmic billing buy-tokens`. The out-of-tokens message also names the right commands: it used to suggest `cosmic billing plans upgrade`, which does not exist.

## 1.18.0

### Minor Changes

- 4447a0f: Payment links for add-ons and workspaces. `cosmic billing addons subscribe --link` creates a Stripe link for an add-on, and so does buying one with no card on file. Add `--workspace` to `cosmic upgrade`, `buy-tokens`, `payment`, `plans list`, or an `addons` command to bill the current workspace instead of the project.

## 1.17.0

### Minor Changes

- 2616e1c: Upgrade a plan or buy AI tokens without the dashboard. `cosmic upgrade` and `cosmic billing buy-tokens` charge the card on file, or create a Stripe payment link that anyone can pay. With `--json` and no `--yes` they return a link and charge nothing, so an agent can send it to the account owner. `cosmic billing payment <id>` checks whether it was paid.

## 1.16.1

### Patch Changes

- ad6c3a5: Keep your login when running agent commands. `agent-status` and `agent-verify` no longer replace an account token or email login with an agent session, and `agent-use` replaces it only when it belongs to a different account. `whoami` now checks the login with the server and exits 1 if it was rejected.
- a61972d: `cosmic update` now commits the changes it generates. Before, ordinary edits were prepared but never committed, and the CLI then waited five minutes for a deployment that could not arrive. It also shows errors from the server, such as a token limit, and follows the deployment of the right Vercel project.

## 1.16.0

### Minor Changes

- 9f4eced: Buying a plan or add-on now shows what is due today and what comes next before it charges the card.
  - A payment the bank needs to confirm prints Stripe's payment link instead of reporting success.
  - A missing or declined card prints a link to the project's billing page.
  - `billing plans subscribe` and `billing addons subscribe` support `--json`. It needs the IDs as options and `--yes` to approve the charge.
  - `billing addons subscribe --addon-id <id> -q <n>` sets the quantity for team members, buckets, objects, and AI tokens. The quantity was ignored before.

## 1.15.0

### Minor Changes

- f819a12: Make the CLI complete enough for an agent to model and edit content.
  - `cosmic types create` and `cosmic types update` accept `--metafields`, and `types update --add-metafields` adds fields without touching existing ones.
  - `cosmic objects save-draft` proposes a change to a published object and leaves the live version alone.
  - `agent-signup`, `agent-verify`, and `agent-status` accept `--json`.
  - `cosmic objects list` now honors `--status` and `--skip`, which were ignored. With `--json`, no matches prints `[]`.

## 1.14.0

### Minor Changes

- 475bccb: Add `cosmic api` for dashboard API requests, and `--yes` to approve the requested action without asking. When piped input ends before a required answer, commands now fail with a message instead of exiting without doing anything.

### Patch Changes

- 7b8e0bf: Default new agents and AI commands to Claude Opus 5.6 (`claude-opus-5-6`).

## 1.13.1

### Patch Changes

- 3a2e5ce: Accept a project API token in `COSMIC_TOKEN`, the variable the SDKs and MCP server read. Personal Access Tokens and project tokens share the `cos_` prefix, so the CLI asks the dashboard API once which kind it is and caches the answer by hash. `COSMIC_PROJECT_TOKEN` still takes priority, and a Personal Access Token in `COSMIC_TOKEN` works as before.

## 1.13.0

### Minor Changes

- ca31b0d: Support project API tokens. Set `COSMIC_PROJECT_TOKEN` (and `COSMIC_BUCKET_SLUG`), or run `cosmic login --project-token`, and content commands use the token's scopes instead of Bucket keys. Adds `cosmic token exchange` to mint a short-lived token, and `cosmic run` to run a command with one.

## 1.12.0

### Minor Changes

- f4348bb: Add `--format` (`png` | `svg`) and `--aspect-ratio` to `cosmic ai image` for vector logos, icons, and illustrations.
