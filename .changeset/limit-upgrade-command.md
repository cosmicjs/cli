---
"@cosmicjs/cli": patch
---

Plan-limit errors now end with the command that lifts the limit, for example `cosmic upgrade` or `cosmic billing buy-tokens`. The out-of-tokens message also names the right commands: it used to suggest `cosmic billing plans upgrade`, which does not exist.
