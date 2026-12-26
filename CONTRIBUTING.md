# Contributing

## Development

```bash
git clone https://github.com/cosmicjs/cli.git
cd cli
bun install
bun run build
bun run dev
```

## Testing

```bash
bun run test
```

Integration tests use your existing CLI login and selected bucket. If you are not logged in, those tests skip.

```bash
cosmic login
cosmic use
```

## Releasing

Releases use [Changesets](https://github.com/changesets/changesets). Add a changeset with `bunx changeset` (`patch` | `minor` | `major`). Do not hand-edit the `version` field in `package.json`.

1. Merge the feature PR to `main`. [Package Checks](.github/workflows/main.yml) must pass.
2. CI opens or updates a **Version Packages** PR that bumps the version and writes `CHANGELOG.md`.
3. Merging that PR publishes `@cosmicjs/cli` to npm.

Do not push `v*.*.*` tags by hand.
