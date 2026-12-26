---
"@cosmicjs/cli": minor
---

`cosmic upgrade --link` now works when you already have a plan. The link charges the difference until the plan renews, and the plan changes once it is paid. With `--json` and no `--yes`, `cosmic upgrade` returns a link for an existing plan too, instead of asking for confirmation.
