---
"@cosmicjs/cli": patch
---

`cosmic agent-signup` now handles signups that a person has to confirm by email, instead of failing on the missing project. It saves the pickup token from that response and sends it on the retry, and it sends the saved agent key when the email matches, because sign-up no longer returns an existing project's keys to a caller who only knows the email. Errors with `--json` include `next_step`, `claim_existing_url`, and `retry_after_seconds`. `cosmic agent-verify` reports the limits the API returns. Agent sessions default to a model the free plan can run, and a premium-model rejection retries with that model.
