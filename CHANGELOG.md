# @cosmicjs/cli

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
