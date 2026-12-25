---
"@cosmicjs/cli": patch
---

Keep your login when running agent commands. `agent-status` and `agent-verify` no longer replace an account token or email login with an agent session, and `agent-use` replaces it only when it belongs to a different account. `whoami` now checks the login with the server and exits 1 if it was rejected.
