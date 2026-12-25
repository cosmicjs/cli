---
"@cosmicjs/cli": patch
---

`cosmic update` now commits the changes it generates. Before, ordinary edits were prepared but never committed, and the CLI then waited five minutes for a deployment that could not arrive. It also shows errors from the server, such as a token limit, and follows the deployment of the right Vercel project.
