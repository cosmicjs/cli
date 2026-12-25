---
"@cosmicjs/cli": minor
---

Buying a plan or add-on now shows what is due today and what comes next before it charges the card.

- A payment the bank needs to confirm prints Stripe's payment link instead of reporting success.
- A missing or declined card prints a link to the project's billing page.
- `billing plans subscribe` and `billing addons subscribe` support `--json`. It needs the IDs as options and `--yes` to approve the charge.
- `billing addons subscribe --addon-id <id> -q <n>` sets the quantity for team members, buckets, objects, and AI tokens. The quantity was ignored before.
