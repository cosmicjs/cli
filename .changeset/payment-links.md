---
"@cosmicjs/cli": minor
---

Upgrade a plan or buy AI tokens without the dashboard. `cosmic upgrade` and `cosmic billing buy-tokens` charge the card on file, or create a Stripe payment link that anyone can pay. With `--json` and no `--yes` they return a link and charge nothing, so an agent can send it to the account owner. `cosmic billing payment <id>` checks whether it was paid.
