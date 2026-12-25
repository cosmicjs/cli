---
'@cosmicjs/cli': minor
---

Make the CLI complete enough for an agent to model and edit content.

- `cosmic types create` and `cosmic types update` accept `--metafields`, and `types update --add-metafields` adds fields without touching existing ones.
- `cosmic objects save-draft` proposes a change to a published object and leaves the live version alone.
- `agent-signup`, `agent-verify`, and `agent-status` accept `--json`.
- `cosmic objects list` now honors `--status` and `--skip`, which were ignored. With `--json`, no matches prints `[]`.
