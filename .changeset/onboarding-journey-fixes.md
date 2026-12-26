---
"@cosmicjs/cli": minor
---

Let agents run `cosmic build` without prompts, and fix commands that reported the wrong result.

- `cosmic build` takes `--repo-name`, `--private`, `--no-deploy`, `--no-repo`, `--output`, and `--with-content`. With `--prompt` and `--yes` it asks nothing and exits when done. If the repository cannot be created, the generated files are saved locally.
- `cosmic build` checks GitHub access and the repository name before it generates the app.
- `cosmic workflows create` and `add-step` run a team agent by ID. `--schedule-type` takes `manual`, `scheduled`, or `event`.
- `cosmic agents approve` runs the operations and reports which ones failed.
- `cosmic workflows executions` lists executions again.
- AI commands show the real reason for a plan error instead of always saying tokens ran out.
- `cosmic objects create` and `update` take `--trigger-webhook`.
- `cosmic use --bucket <slug>` works with a login alone and selects the bucket's project. Logging in again keeps the bucket keys, and login follows `COSMIC_API_ENV`.
