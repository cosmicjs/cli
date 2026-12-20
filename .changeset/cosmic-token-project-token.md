---
"@cosmicjs/cli": patch
---

Accept a project API token in `COSMIC_TOKEN`, the variable the SDKs and MCP server read. Personal Access Tokens and project tokens share the `cos_` prefix, so the CLI asks the dashboard API once which kind it is and caches the answer by hash. `COSMIC_PROJECT_TOKEN` still takes priority, and a Personal Access Token in `COSMIC_TOKEN` works as before.
