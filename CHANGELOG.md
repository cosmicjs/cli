# @cosmicjs/cli

## 1.13.0

### Minor Changes

- ca31b0d: Support project API tokens. Set `COSMIC_PROJECT_TOKEN` (and `COSMIC_BUCKET_SLUG`), or run `cosmic login --project-token`, and content commands use the token's scopes instead of Bucket keys. Adds `cosmic token exchange` to mint a short-lived token, and `cosmic run` to run a command with one.

## 1.12.0

### Minor Changes

- f4348bb: Add `--format` (`png` | `svg`) and `--aspect-ratio` to `cosmic ai image` for vector logos, icons, and illustrations.
