---
"@cosmicjs/cli": minor
---

Support project API tokens. Set `COSMIC_PROJECT_TOKEN` (and `COSMIC_BUCKET_SLUG`), or run `cosmic login --project-token`, and content commands use the token's scopes instead of Bucket keys. Adds `cosmic token exchange` to mint a short-lived token, and `cosmic run` to run a command with one.
