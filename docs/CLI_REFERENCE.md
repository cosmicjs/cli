# Cosmic CLI - Full Reference

Complete command reference for the Cosmic CLI. For a quick overview, see the [README](../README.md).

## Table of Contents

- [Interactive Shell](#interactive-shell)
- [Global Options](#global-options)
- [Authentication](#authentication)
- [Agent signup](#agent-signup)
- [Context & Navigation](#context--navigation)
- [Objects](#objects)
- [Types](#types)
- [Media](#media)
- [Media Folders](#media-folders)
- [Billing](#billing)
- [Insights](#insights)
- [Repositories](#repositories)
- [Deployments](#deployments)
- [Webhooks](#webhooks)
- [Team](#team)
- [Domains](#domains)
- [Workflows](#workflows)
- [Agents](#agents)
- [AI Generation](#ai-generation)
- [Interactive Chat](#interactive-chat)
- [Shortcut Commands](#shortcut-commands)
  - [`cosmic content`](#cosmic-content)
  - [`cosmic build`](#cosmic-build)
  - [`cosmic update`](#cosmic-update)
  - [`cosmic automate`](#cosmic-automate)
- [Configuration](#configuration)
- [Command Aliases](#command-aliases)

---

## Interactive Shell

### `cosmic shell`

Start an interactive shell session where you can run commands without the `cosmic` prefix.

```bash
cosmic shell
```

**Alias:** `cosmic sh`

#### Shell Session Example

```
$ cosmic shell

  Cosmic Shell v1.0.0
  Logged in as: you@example.com
  Context: my-workspace / my-project / production

  Type commands without "cosmic" prefix. Use "!" for system shell.
  Type "help" for commands, "exit" to quit.

cosmic my-workspace/production> ls
cosmic my-workspace/production> objects list
cosmic my-workspace/production> cd posts
cosmic my-workspace/production> !git status
cosmic my-workspace/production> exit
Goodbye!
$
```

#### Shell Features

| Feature | Description |
|---------|-------------|
| No prefix needed | Type `ls` instead of `cosmic ls` |
| System commands | Use `!` prefix for shell commands (`!ls`, `!git status`, etc.) |
| Dynamic prompt | Shows current workspace/bucket context |
| Command history | Use arrow keys to navigate command history |
| Context updates | Prompt updates when context changes (after `cd`, `use`, etc.) |

#### Shell Commands

| Command | Description |
|---------|-------------|
| `help` | Show available commands |
| `exit`, `quit` | Exit the shell |
| `!<command>` | Run system shell command |

#### Navigation Commands (in shell)

```bash
ls                    # List contents at current level
cd <path>             # Navigate to project/bucket/type
pwd                   # Show current location
use [workspace]       # Set workspace (or "-" for default)
context               # Show current context
```

#### Content Commands (in shell)

```bash
objects list          # List objects
objects get <id>      # Get object details
types list            # List object types
media list            # List media files
```

#### AI Commands (in shell)

```bash
chat                  # Start AI chat
content               # Content mode chat
build                 # Build mode chat
update [repo]         # Update repo mode chat
automate              # Automate mode chat (agents & workflows)
ai generate <prompt>  # Generate text
ai image <prompt>     # Generate image
ai audio <text>       # Generate audio (TTS)
```

#### Other Commands (in shell)

```bash
types list            # List object types
media folders list    # List media folders
billing usage         # Show project usage
billing plans list    # List available plans
agents list           # List agents
workflows list        # List workflows
repos list            # List repositories
webhooks list         # List webhooks
team list             # List team members
domains list          # List domains
```

---

## Global Options

These options work on the root command. `--json` is on data and mutation commands. Interactive commands such as `chat`, `login`, and `use` do not take `--json`.

| Option | Description |
|--------|-------------|
| `--json` | Output as JSON for scripting/automation |
| `-v, --verbose` | Enable verbose output |
| `--no-color` | Disable colored output |
| `--help` | Show help for command |
| `--version` | Show CLI version |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `COSMIC_DEBUG=1` | Enable debug output with detailed error information |
| `COSMIC_TOKEN` | Account Token for account commands, or a project API token, as the SDKs and MCP server read it. The CLI asks the API which kind it is once per token |
| `COSMIC_PROJECT_TOKEN` | Project API token for content commands. Takes priority over `COSMIC_TOKEN` |
| `COSMIC_BUCKET_SLUG` | Bucket to use with `COSMIC_PROJECT_TOKEN` when no Bucket is selected |

---

## Authentication

### `cosmic login`

Opens the browser, shows a code, and waits until you approve it. The CLI stores an account token. `--password-login` still asks for email and password, and prints a warning.

```bash
# Browser login
cosmic login

# Login with an Account Token
cosmic login --token cos_YOUR_TOKEN

# Email and password, until the next major version
cosmic login --password-login
```

**Options:**

| Flag | Description |
|---|---|
| `-e, --email <email>` | Email address, with `--password-login` |
| `-p, --password <password>` | Password |
| `--password-login` | Log in with email and password instead of the browser |
| `-t, --token <token>` | Account Token (cos_...) |
| `--project-token <token>` | Project API token (cos_...) for content commands, limited to its scopes |
| `--bucket <slug>` | Bucket slug to use with `--project-token` |

**Environment variable:** Set `COSMIC_TOKEN` to authenticate without running `cosmic login`. This takes priority over stored credentials.

```bash
export COSMIC_TOKEN=cos_YOUR_TOKEN
```

Create tokens at [Account Settings > API Tokens](https://app.cosmicjs.com/account/api-tokens).

### Project API tokens

A project token limits content commands to the Buckets, actions, and Object Types you choose. Set it with `cosmic login --project-token`, or with the `COSMIC_PROJECT_TOKEN` (or `COSMIC_TOKEN`) and `COSMIC_BUCKET_SLUG` environment variables. `objects`, `media`, `types`, and `ai` commands then use the content API with that token. Account commands still need `cosmic login`. Media folder commands and `types duplicate` also need a login.

### `cosmic token exchange`

Mint a short-lived token from your project token. The new token can only narrow the parent's access and lasts from one minute to one day. With no flags, the new token keeps the parent token's scopes.

```bash
cosmic token exchange --bucket my-bucket --actions objects:read,drafts:write --types posts --expires 15m
```

Prints the token, or the full response with `--json`. Narrowing requires `--actions`.

| Flag | Description |
|---|---|
| `-b, --bucket <slug>` | Limit the token to this Bucket. Requires `--actions`. |
| `-a, --actions <list>` | Comma-separated actions |
| `-t, --types <list>` | Comma-separated Object Type slugs. Requires `--actions`. |
| `-e, --expires <duration>` | Lifetime, `60s` to `24h` (default `1h`) |
| `--json` | Print the token, expiry, and scopes as JSON |

### `cosmic run`

Run a command with a fresh short-lived token. The child process gets the token in `COSMIC_TOKEN` (for the SDKs and MCP server) and `COSMIC_PROJECT_TOKEN` (for the CLI), plus `COSMIC_BUCKET_SLUG`, and no other Cosmic credentials.

```bash
cosmic run --actions objects:read,drafts:write --expires 30m -- node agent.js
```

Takes the same flags as `cosmic token exchange`, except `--json`. The default lifetime is `30m`.

### `cosmic logout`

Clear stored credentials.

```bash
cosmic logout
```

### `cosmic whoami`

Show the current login and check it with the server. Exits 1 if the login was rejected.

```bash
cosmic whoami
```

---

## Agent signup

Use these commands when the human has no Cosmic account. Pass `--json` so an agent can read the result. After `agent-signup`, content commands already target the new bucket.

### `cosmic agent-signup`

Create an unclaimed project tied to a human email. Cosmic emails a 6-digit code.

```bash
cosmic agent-signup --email tony@example.com --project "Recipe Blog" --agent-id my-agent --json
```

| Flag | Description |
|---|---|
| `-e, --email <email>` | Human email. Ask the user; do not invent one |
| `-p, --project <name>` | Project name |
| `--agent-id <id>` | Calling agent platform |
| `--client <client>` | Optional client identifier |
| `--prompt-hint <text>` | Optional summary of what the human asked for |
| `--json` | Print the full signup response, including bucket keys |

The JSON includes `agent_key` and `bucket.slug`, `bucket.read_key`, and `bucket.write_key`. Unclaimed projects are deleted after 14 days. On `user_already_exists`, follow `next_step` in the error.

When signup volume is high, the command prints `"code": "human_confirmation_required"` and exits with status 1. No project exists yet. The CLI saves the `pickup_token` from that response. Ask the human to open the confirmation email from Cosmic, then run the same command again. The retry sends the saved token, so the keys come back to this CLI.

If an unverified project already exists for the email, signup fails with `agent_signup_pending` unless this CLI still has that project's `agent_key`. Run `cosmic agent-status` to recover the bucket keys.

### `cosmic agent-verify`

Submit the 6-digit code. Raises the starter limits to 20 AI generations, 200 objects, and 25 MB media. Full free-tier limits start when the human claims the project.

```bash
cosmic agent-verify 123456 --json
```

The JSON includes `dashboard_url`. Give that link to the human. Do not open it yourself. It works once and expires in 24 hours.

### `cosmic agent-status`

Show claim status, plan, and remaining limits.

```bash
cosmic agent-status --json
```

### `cosmic agent-use`

Switch the CLI back to the bucket created by the latest `agent-signup`.

```bash
cosmic agent-use --json
```

### `cosmic agent-keys`

Print the stored bucket keys and `agent_key`.

```bash
cosmic agent-keys --json
```

---

## Context & Navigation

### `cosmic use`

Set the working context (workspace, project, bucket). Runs interactively to let you select from available options.

```bash
# Interactive selection
cosmic use

# Switch to a specific workspace
cosmic use <workspace-slug>

# Switch to default projects (no workspace)
cosmic use -
cosmic use --default

# Switch to a bucket and its project (needs a login)
cosmic use --bucket=<slug>

# With bucket keys (no login required)
cosmic use --bucket=<slug> --read-key=<key> --write-key=<key>
```

Bucket keys can run `objects` (including publish and unpublish), `types` (except duplicate), `media` list, get, upload, and delete, and AI generation through the content API. Account commands, media folders, `types duplicate`, and `cosmic models` still need `cosmic login`. An Account Token login uploads media with the bucket write key, because the dashboard upload route only accepts a user JWT. If a stored login is rejected and bucket keys are present, content commands retry with the keys.

**Options:**
| Option | Description |
|--------|-------------|
| `-d, --default` | Switch to default projects (no workspace) |
| `--bucket <slug>` | Bucket slug |
| `--read-key <key>` | Bucket read key |
| `--write-key <key>` | Bucket write key |

### `cosmic context`

Show current working context.

```bash
cosmic context
```

### `cosmic workspaces`

List available workspaces.

```bash
cosmic workspaces
cosmic workspaces --json
```

### `cosmic projects`

List projects in current workspace.

```bash
cosmic projects
cosmic projects --json
```

### `cosmic projects create`

Create a project. Pass `--title` to skip the prompts.

```bash
cosmic projects create
cosmic projects create --title "Recipe Blog" --json
cosmic projects create --title "Recipe Blog" --prompt "A recipe blog with recipes, categories, and authors" --json
```

| Option | Description |
|--------|-------------|
| `--title <title>` | Project title |
| `--description <description>` | Project description |
| `--prompt <prompt>` | Content model description, saved on the project |
| `--json` | Output as JSON |

`--prompt` does not build the model. Use `cosmic types create`, or `cosmic content -p "..."`.

### `cosmic models`

List available AI models.

```bash
cosmic models
cosmic models --json
```

### `cosmic ls`

List contents at current navigation level.

```bash
cosmic ls                     # List at current level
cosmic ls /                   # List all projects
cosmic ls /project-id         # List buckets in project
cosmic ls /project/bucket     # List object types in bucket
```

### `cosmic cd`

Navigate the content hierarchy.

```bash
cosmic cd project-id          # Navigate into project
cosmic cd bucket-slug         # Navigate into bucket
cosmic cd posts               # Navigate into object type
cosmic cd ..                  # Go up one level
cosmic cd /                   # Go to root
```

### `cosmic pwd`

Show current navigation location.

```bash
cosmic pwd
```

---

## Objects

### `cosmic objects list`

List objects in current bucket.

```bash
cosmic objects list
cosmic objects ls                            # Alias
cosmic objects list --props "id,title,type"  # Select specific fields
```

**Options:**
| Option | Description |
|--------|-------------|
| `-t, --type <slug>` | Filter by object type |
| `-s, --status <status>` | `published`, `draft` (never published), or `any` (default, the latest version of each) |
| `-l, --limit <n>` | Limit results (default: 10) |
| `-p, --props <props>` | Properties to return (comma-separated, e.g. `"id,title,slug,metadata"`) |
| `-d, --depth <n>` | Depth for nested object references |
| `--skip <n>` | Skip results (for pagination) |
| `--json` | Output as JSON |

### `cosmic objects get`

Get object details.

```bash
cosmic objects get <id>
cosmic objects get <id> --json
cosmic objects get <id> --props "id,title,metadata" --depth 2
```

**Options:**
| Option | Description |
|--------|-------------|
| `-p, --props <props>` | Properties to return (comma-separated) |
| `-d, --depth <n>` | Depth for nested object references |
| `--json` | Output as JSON |

### `cosmic objects create`

Create a new object (interactive).

```bash
cosmic objects create
cosmic objects create --type=posts
cosmic objects create --type=posts --title="My Post"
cosmic objects create --type=posts --title="My Post" --thumbnail=hero.jpg
```

**Options:**
| Option | Description |
|--------|-------------|
| `--type <slug>` | Object type slug |
| `--title <title>` | Object title |
| `--slug <slug>` | Object slug |
| `--status <status>` | Status (`published`, `draft`) |
| `--content <content>` | Content/body text |
| `--metadata <json>` | Metadata as JSON string |
| `--thumbnail <name>` | Media `name` for the built-in thumbnail |
| `--trigger-webhook` | Send this change to matching webhooks |
| `--json` | Output as JSON |

### `cosmic objects update`

Update an existing object.

```bash
cosmic objects update <id> --title="New Title"
cosmic objects update <id> --metadata='{"key":"value"}'
cosmic objects update <id> --thumbnail=hero.jpg
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | New title |
| `--slug <slug>` | New slug |
| `--status <status>` | New status |
| `--content <content>` | New content |
| `--metadata <json>` | New metadata (JSON) |
| `--thumbnail <name>` | Media `name` for the built-in thumbnail |
| `--trigger-webhook` | Send this change to matching webhooks |
| `--json` | Output as JSON |

### `cosmic objects save-draft`

Save changes as a draft for review. The published version stays live until someone publishes the draft. Works with a drafts-only project token.

```bash
cosmic objects save-draft <id> --title "New title"
cosmic objects save-draft <id> --metadata '{"body":"Proposed copy"}'
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | New title |
| `--slug <slug>` | New slug |
| `--content <content>` | New content |
| `--metadata <json>` | Changed metadata (JSON). Fields you leave out keep their values |
| `--json` | Output as JSON |

### `cosmic objects delete`

Delete an object.

```bash
cosmic objects delete <id>
cosmic objects rm <id>                       # Alias
cosmic objects delete <id> --force           # Skip confirmation
```

### `cosmic objects publish`

Publish a draft object.

```bash
cosmic objects publish <id>
```

### `cosmic objects types`

Deprecated. Use `cosmic types list`. The command still runs and prints that notice on stderr.

---

## Types

### `cosmic types list`

List object types in current bucket.

```bash
cosmic types list
cosmic types ls                             # Alias
cosmic types list --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic types get`

Get object type details including metafields.

```bash
cosmic types get <slug>
cosmic types get posts --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic types create`

Create a new object type.

```bash
cosmic types create
cosmic types create --title "Blog Posts"
cosmic types create --title "Posts" --slug posts --emoji "📝"
cosmic types create --title "Posts" --metafields '[{"key":"body","title":"Body","type":"rich-text"}]'
cosmic types create --title "Posts" --metafields @fields.json
cosmic types add                             # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | Object type title |
| `--slug <slug>` | Object type slug (auto-generated from title) |
| `--singular <name>` | Singular display name |
| `--emoji <emoji>` | Emoji icon |
| `--singleton` | Create as singleton type |
| `--metafields <json>` | Fields as a JSON array, or `@file.json` (`@-` for stdin). Each needs `key`, `title`, and `type` |
| `--json` | Output as JSON |

### `cosmic types update`

Update an object type.

```bash
cosmic types update <slug> --title "New Title"
cosmic types update posts --emoji "✍️"
cosmic types update posts --add-metafields '[{"key":"author","title":"Author","type":"text"}]'
cosmic types edit posts --singular "Post"    # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | New title |
| `--slug <slug>` | New slug |
| `--singular <name>` | New singular name |
| `--emoji <emoji>` | New emoji |
| `--singleton` | Set as singleton |
| `--no-singleton` | Unset singleton |
| `--add-metafields <json>` | Add fields and keep the existing ones |
| `--metafields <json>` | Replace all fields. Fields you leave out are removed |
| `--json` | Output as JSON |

### `cosmic types delete`

Delete an object type and all its objects.

```bash
cosmic types delete <slug>
cosmic types rm <slug>                       # Alias
cosmic types delete <slug> --force           # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |

### `cosmic types duplicate`

Duplicate an object type (copies structure, not objects).

```bash
cosmic types duplicate <slug>
cosmic types dup <slug>                      # Alias
cosmic types duplicate posts --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

---

## Media

### `cosmic media list`

List media files.

```bash
cosmic media list
cosmic media ls                              # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `--folder <folder>` | Filter by folder |
| `--limit <n>` | Limit results |
| `--json` | Output as JSON |

### `cosmic media get`

Get media file details.

```bash
cosmic media get <id>
cosmic media get <id> --json
```

### `cosmic media upload`

Upload a file to the media library.

```bash
cosmic media upload ./image.png
cosmic media upload ./photo.jpg --folder=photos
cosmic media upload ./hero.png --alt-text="Hero image"
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --folder <folder>` | Target folder |
| `-a, --alt-text <text>` | Alt text for accessibility |
| `--json` | Output as JSON |

### `cosmic media delete`

Delete a media file.

```bash
cosmic media delete <id>
cosmic media rm <id>                         # Alias
cosmic media delete <id> --force             # Skip confirmation
```

### `cosmic media move`

Move media files into a folder.

```bash
cosmic media move <ids...> --folder <folderSlug>
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --folder <folder>` | **Required.** Target folder slug |

**Examples:**
```bash
cosmic media move abc123 --folder photos
cosmic media move abc123 def456 --folder documents
```

### `cosmic media unfolder`

Remove media files from their folder (unfile them).

```bash
cosmic media unfolder <ids...>
```

**Examples:**
```bash
cosmic media unfolder abc123
cosmic media unfolder abc123 def456
```

---

## Media Folders

Manage media folders within a bucket. Folders are nested under the `media` command.

### `cosmic media folders list`

List all media folders in the current bucket.

```bash
cosmic media folders list
cosmic media folders ls                      # Alias
cosmic media folders list --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic media folders create`

Create a new media folder.

```bash
cosmic media folders create
cosmic media folders add                     # Alias
cosmic media folders create --title "Photos"
cosmic media folders create --title "Photos" --slug photos --emoji "📸"
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | Folder title (prompted if not provided) |
| `--slug <slug>` | Folder slug (auto-generated from title) |
| `--emoji <emoji>` | Folder emoji icon |
| `--json` | Output as JSON |

### `cosmic media folders update`

Update a media folder.

```bash
cosmic media folders update <slug> --title "New Name"
cosmic media folders edit <slug> --emoji "🖼️"    # Alias
cosmic media folders update photos --slug images
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | New title |
| `--slug <slug>` | New slug |
| `--emoji <emoji>` | New emoji |
| `--json` | Output as JSON |

### `cosmic media folders delete`

Delete a media folder. Media files in the folder will be unfiled but not deleted.

```bash
cosmic media folders delete <slug>
cosmic media folders rm <slug>               # Alias
cosmic media folders delete <slug> --force   # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |

---

## Insights

Read Cosmic Insights website analytics for a project. Needs a login or an account token with analytics read access. Project tokens and bucket keys cannot read Insights.

The project is `--project`, then the selected project. With neither, a terminal asks, and `--json` returns an error that lists your projects. Dates are UTC. The default range is the last 7 days, including today.

```bash
cosmic insights                               # Totals, top pages, and top sources
cosmic insights --today                       # Today only
cosmic insights --days 30                     # The last 30 days
cosmic insights --start 2026-12-01 --end 2026-12-15
cosmic insights pages --limit 20              # Top pages, with bounce rate
cosmic insights sources                       # Sources, mediums, and campaigns
cosmic insights events                        # Custom events, conversions, and revenue
cosmic insights --project "My Site" --json    # Another project, without changing context
cosmic insights --bucket my-bucket            # Only traffic tagged with one bucket
```

| Option | Description |
|--------|-------------|
| `--project <id\|title>` | Project to report on (default: the selected project) |
| `--bucket <slug>` | Only traffic tagged with this bucket |
| `--today` | Today only |
| `--days <n>` | The last n days, including today |
| `--start <date>` | First day, `YYYY-MM-DD` |
| `--end <date>` | Last day, `YYYY-MM-DD` |
| `--limit <n>` | Maximum rows |
| `--json` | Output as JSON |

Visitors are counted once per UTC day, so a range total adds up daily visitors.

---

## Billing

Manage project billing, plans, addons, and usage. Commands use the current project (set it with `cosmic cd`). Where a command takes `--workspace`, it bills the current workspace instead (set it with `cosmic use`).

### `cosmic billing usage`

Show project usage statistics (API requests, storage, AI tokens, users, buckets).

```bash
cosmic billing usage
cosmic billing usage --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic billing portal`

Open the Stripe billing portal in your browser to manage payment methods, view invoices, and more.

```bash
cosmic billing portal
```

### `cosmic upgrade`

Upgrade the project's or workspace's plan. In a terminal, it shows the charge and asks before charging the card on file. With no usable card, or with `--link`, it creates a Stripe payment link, waits for the payment, and confirms.

```bash
cosmic upgrade                               # Pick a plan
cosmic upgrade team
cosmic upgrade team --yearly
cosmic upgrade team --link                   # Pay on Stripe's page instead
cosmic upgrade team --json                   # Return a payment link, charge nothing
cosmic upgrade small --workspace             # Upgrade the current workspace
```

**Options:**
| Option | Description |
|--------|-------------|
| `--yearly` | Pay yearly instead of monthly |
| `--price-id <priceId>` | Stripe price ID, instead of a plan name |
| `--link` | Create a payment link instead of charging the card on file |
| `--workspace` | Use the current workspace instead of the project |
| `--json` | Output as JSON |

If you already have a plan, a link charges the difference until it renews, and the plan changes once it is paid. The card on file puts that difference on your next invoice instead. A link can't move to a cheaper plan or switch between monthly and yearly. Use the card on file for those.

### `cosmic billing buy-tokens`

Buy a pack of AI tokens for the project or workspace. Works like `cosmic upgrade`.

```bash
cosmic billing buy-tokens                    # Pick a pack
cosmic billing buy-tokens --pack "10M Token Pack"
cosmic billing buy-tokens --pack "10M Token Pack" --link
```

**Options:**
| Option | Description |
|--------|-------------|
| `--pack <pack>` | Token pack name or ID |
| `--link` | Create a payment link instead of charging the card on file |
| `--workspace` | Use the current workspace instead of the project |
| `--json` | Output as JSON |

### `cosmic billing payment`

Check whether a payment link has been paid.

```bash
cosmic billing payment <id>
cosmic billing payment <id> --wait --json    # Wait up to 15 minutes
cosmic billing payment <id> --workspace      # A link for the current workspace
```

| Status | Meaning |
|--------|---------|
| `open` | Not paid yet |
| `processing` | Paid, not applied yet |
| `applied` | Paid, and the project or workspace has what was bought |
| `expired` | Not paid in time, or replaced by a newer link |
| `refunded` | Paid, but it could not be used, for example because the plan was bought another way first, so the payment was refunded |
| `canceled` | Paid, and what it bought has since been cancelled |

### Plans

#### `cosmic billing plans list`

List available plans with pricing.

```bash
cosmic billing plans list
cosmic billing plans ls                      # Alias
cosmic billing plans list --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--workspace` | Use the current workspace instead of the project |
| `--json` | Output as JSON |

#### `cosmic billing plans subscribe`

Deprecated. Use `cosmic upgrade`, which can charge the card on file or return a payment link. The command still runs and prints that notice on stderr.

#### `cosmic billing plans cancel`

Cancel the current plan subscription.

```bash
cosmic billing plans cancel
cosmic billing plans cancel --force          # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |

### Addons

#### `cosmic billing addons list`

List available addons with pricing and subscription status. Shows actual quantities for per-unit addons (users, buckets, AI tokens).

```bash
cosmic billing addons list
cosmic billing addons ls                     # Alias
cosmic billing addons list --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--workspace` | Use the current workspace instead of the project |
| `--json` | Output as JSON |

#### `cosmic billing addons subscribe`

Subscribe to an addon. Shows an interactive picker with current subscription status if no IDs are provided. Quantity-based addons (additional users, buckets, AI tokens) prompt for quantity and default to the current value. AI input and output tokens are managed together in a single form. All purchases require confirmation before proceeding. With no usable card, or with `--link`, it creates a Stripe payment link. A link can only start an addon, not change the quantity of one you have.

```bash
cosmic billing addons subscribe
cosmic billing addons add                    # Alias
cosmic billing addons subscribe --addon-id prod_123 --price-id price_456
cosmic billing addons subscribe --addon-id prod_123 -q 5   # Set the total for a per-unit addon
cosmic billing addons subscribe --addon-id prod_123 -q 5 --link
cosmic billing addons subscribe --workspace  # Addons for the current workspace
```

**Options:**
| Option | Description |
|--------|-------------|
| `--addon-id <addonId>` | Stripe addon/product ID |
| `--price-id <priceId>` | Stripe price ID |
| `-q, --quantity <number>` | Quantity for per-unit addons (prompted if not provided) |
| `--link` | Create a payment link instead of charging the card on file |
| `--workspace` | Use the current workspace instead of the project |
| `--json` | Output as JSON |

#### `cosmic billing addons cancel`

Cancel an addon subscription.

```bash
cosmic billing addons cancel <addonId>
cosmic billing addons rm <addonId>           # Alias
cosmic billing addons cancel <addonId> --force
```

**Options:**
| Option | Description |
|--------|-------------|
| `--workspace` | Use the current workspace instead of the project |
| `-f, --force` | Skip confirmation |

### Paying from scripts and agents

**With a payment link.** `cosmic upgrade` and `cosmic billing buy-tokens` create a link and charge nothing unless you pass `--yes`. `cosmic billing addons subscribe` does with `--link`. Send `payment_url` to the account owner, then run `check_command`. Anyone with the link can pay it, without a Cosmic login. It works for up to 24 hours, and creating another link for the same thing replaces it.

```json
{
  "status": "payment_required",
  "id": "cs_...",
  "payment_url": "https://checkout.stripe.com/...",
  "expires_at": "2026-12-26T18:00:00.000Z",
  "charge": { "due_today": 299, "recurring_amount": 299, "interval": "month" },
  "check_command": "cosmic billing payment cs_... --json"
}
```

With `--yes` and no `--link`, all three charge the card on file. If there is no usable card, or the token's billing permission is set to ask, they return a link instead.

**With the card on file.** `upgrade` and `addons subscribe` always work out the charge first. If that fails, nothing is bought. With `--json`, pass the IDs as options, and `--yes` to approve the charge.

| Result | Exit code | JSON |
|--------|-----------|------|
| Bought | 0 | `status: "applied"`, `message`, `charge` |
| The bank needs the cardholder to confirm | 0 | `status: "payment_required"`, `message`, `payment_url`, `charge` |
| `--yes` is missing | 1 | `error.code: "confirmation_required"`, `charge` |
| No card on file, or it was declined, and a link can't be used | 1 | `error.code: "card_required"`, `billing_url` |

With `payment_required`, nothing has changed yet. Send `payment_url` to the cardholder rather than running the command again, which would replace that payment with a new one.

`-q` sets the total, not the number to add, and `0` cancels. AI token quantities are in millions, and setting input or output tokens leaves the other as it is.

### `cosmic billing open`

Open the billing management page in your browser.

```bash
cosmic billing open
```

> **Note:** Quantity-based addons (additional users, buckets, AI tokens) are managed through `cosmic billing addons subscribe`, which will prompt for quantities when applicable.

---

## Repositories

### `cosmic repos list`

List connected GitHub repositories.

```bash
cosmic repos list
cosmic repos ls                              # Alias
cosmic repos                                 # Default action
cosmic repositories list                     # Full alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic repos get`

Get repository details.

```bash
cosmic repos get <id>
cosmic repos get <id> --json
```

### `cosmic repos connect`

Connect a GitHub repository.

```bash
cosmic repos connect
cosmic repos connect --url https://github.com/user/repo
cosmic repos add --url https://github.com/user/repo    # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-n, --name <name>` | Repository name |
| `-u, --url <url>` | GitHub repository URL |
| `-f, --framework <fw>` | Framework (`nextjs`, `react`, `vue`, `nuxt`, `astro`, `svelte`, `other`) |
| `--json` | Output as JSON |

### `cosmic repos delete`

Disconnect a repository (does not delete the GitHub repo).

```bash
cosmic repos delete <id>
cosmic repos rm <id>                         # Alias
cosmic repos delete <id> --force             # Skip confirmation
```

### `cosmic repos clone`

Clone a repository locally and auto-create a `.env` file with Cosmic bucket API keys.

```bash
cosmic repos clone                           # Interactive selection
cosmic repos clone <repositoryId>            # Clone by repository ID
cosmic repos clone <github-url>              # Clone by GitHub URL
cosmic repos clone <id> -d my-project        # Custom directory name
cosmic repos clone <id> -b develop           # Clone specific branch
cosmic repos clone <id> --no-env             # Skip .env creation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-d, --directory <dir>` | Target directory name (default: repo name) |
| `-b, --branch <branch>` | Branch to clone (default: repo's default branch) |
| `--no-env` | Skip creating the .env file |
| `--json` | Output as JSON |

**What it does:**
1. Clones the repository using `git clone`
2. Creates a `.env` file with:
   - `COSMIC_BUCKET_SLUG` - Your bucket slug
   - `COSMIC_READ_KEY` - API read key
   - `COSMIC_WRITE_KEY` - API write key
   - `NEXT_PUBLIC_COSMIC_BUCKET_SLUG` - For Next.js client-side
   - `NEXT_PUBLIC_COSMIC_READ_KEY` - For Next.js client-side

**Examples:**
```bash
# Interactive - shows list of connected repos to choose from
cosmic repos clone

# Clone by repository ID
cosmic repos clone 507f1f77bcf86cd799439011

# Clone a GitHub URL
cosmic repos clone https://github.com/cosmicjs/nextjs-blog

# Clone to a specific directory
cosmic repos clone 507f1f77bcf86cd799439011 -d my-blog

# Clone a specific branch
cosmic repos clone 507f1f77bcf86cd799439011 -b develop

# Clone without creating .env (if you have your own setup)
cosmic repos clone 507f1f77bcf86cd799439011 --no-env
```

**Output example:**
```
  Cloning my-blog into my-blog...

Cloning into 'my-blog'...
remote: Enumerating objects: 150, done.
...

  ✓ Repository cloned to my-blog
  Fetching bucket API keys...
  ✓ API keys configured
  ✓ Created .env with Cosmic bucket keys

  Environment Variables
  COSMIC_BUCKET_SLUG   my-bucket
  COSMIC_READ_KEY      abc123...
  COSMIC_WRITE_KEY     xyz789...

  Next steps
    1. cd my-blog
    2. npm install # or bun install
    3. npm run dev # Start development server
```

### Environment Variables (Vercel Deployment)

Manage environment variables for repository deployments. These are synced to Vercel when you deploy.

#### `cosmic repos env list <repoId>`

List environment variables for a repository.

```bash
cosmic repos env list <repoId>
cosmic repos env ls <repoId>                 # Alias
cosmic repos env list <repoId> --json
```

#### `cosmic repos env create <repoId>`

Add an environment variable.

```bash
cosmic repos env create <repoId>
cosmic repos env add <repoId>                  # Alias
cosmic repos env create <repoId> -k API_KEY -v secret123
cosmic repos env create <repoId> -k API_KEY -v secret123 -t production,preview
cosmic repos env create <repoId> -k NEXT_PUBLIC_SITE_URL -v https://example.com --type plain
```

**Options:**
| Option | Description |
|--------|-------------|
| `-k, --key <key>` | Environment variable key |
| `-v, --value <value>` | Value |
| `-t, --target <targets>` | Target environments: `production`, `preview`, `development` (comma-separated, default: all) |
| `--type <type>` | `encrypted` (default) or `plain` (for client-side vars like `NEXT_PUBLIC_*`) |
| `--json` | Output as JSON |

#### `cosmic repos env edit <repoId> <key>`

Edit an existing environment variable.

```bash
cosmic repos env edit <repoId> API_KEY -v new-value
cosmic repos env edit <repoId> API_KEY -t production
cosmic repos env edit <repoId> API_KEY --type plain
```

**Options:**
| Option | Description |
|--------|-------------|
| `-v, --value <value>` | New value |
| `-t, --target <targets>` | Target environments (comma-separated) |
| `--type <type>` | `encrypted` or `plain` |
| `--json` | Output as JSON |

#### `cosmic repos env delete <repoId> <key>`

Delete an environment variable.

```bash
cosmic repos env delete <repoId> API_KEY
cosmic repos env rm <repoId> API_KEY         # Alias
cosmic repos env delete <repoId> API_KEY -f  # Skip confirmation
```

### Custom Domains (Vercel Deployment)

Manage custom domains for repository deployments. Domains are added to the Vercel project linked to the repository.

#### `cosmic repos domains list <repoId>`

List domains for a repository.

```bash
cosmic repos domains list <repoId>
cosmic repos domains ls <repoId>             # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

#### `cosmic repos domains create <repoId> <domain>`

Add a domain to a repository.

```bash
cosmic repos domains create <repoId> www.example.com
cosmic repos domains add <repoId> www.example.com     # Alias
cosmic repos domains create <repoId> www.example.com -r example.com
cosmic repos domains create <repoId> blog.example.com --redirect-status 302
```

**Options:**
| Option | Description |
|--------|-------------|
| `-r, --redirect <url>` | Redirect URL or domain |
| `--redirect-status <code>` | Redirect status code: `301`, `302`, `307`, `308` (default: 301) |
| `--json` | Output as JSON |

#### `cosmic repos domains edit <repoId> <domain>`

Update domain settings (redirect configuration).

```bash
cosmic repos domains edit <repoId> www.example.com -r https://example.com
cosmic repos domains edit <repoId> www.example.com -r ""   # Remove redirect
cosmic repos domains edit <repoId> www.example.com --redirect-status 302
```

**Options:**
| Option | Description |
|--------|-------------|
| `-r, --redirect <url>` | Redirect URL or domain (empty to remove redirect) |
| `--redirect-status <code>` | Redirect status code: `301`, `302`, `307`, `308` |
| `--json` | Output as JSON |

#### `cosmic repos domains delete <repoId> <domain>`

Remove a domain from a repository.

```bash
cosmic repos domains delete <repoId> www.example.com
cosmic repos domains rm <repoId> www.example.com           # Alias
cosmic repos domains delete <repoId> www.example.com -f    # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |
| `--json` | Output as JSON |

### Branch Management

#### `cosmic repos branches <repoId> list`

List branches for a repository.

```bash
cosmic repos branches <repoId> list
cosmic repos branches <repoId> ls            # Alias
cosmic repos branches <repoId>               # Default action
```

#### `cosmic repos branches <repoId> create`

Create a new branch.

```bash
cosmic repos branches <repoId> create
cosmic repos branches <repoId> create --name feature-x
cosmic repos branches <repoId> create --name feature-x --from main
```

**Options:**
| Option | Description |
|--------|-------------|
| `-n, --name <name>` | Branch name |
| `--from <branch>` | Source branch (default: main) |
| `--json` | Output as JSON |

#### `cosmic repos branches <repoId> delete`

Delete a branch.

```bash
cosmic repos branches <repoId> delete <branchName>
cosmic repos branches <repoId> rm <branchName>       # Alias
cosmic repos branches <repoId> delete <name> --force # Skip confirmation
```

### Pull Request Management

#### `cosmic repos pr list <repoId>`

List pull requests for a repository.

```bash
cosmic repos pr list <repoId>
cosmic repos pr ls <repoId>                          # Alias
cosmic repos pull-requests list <repoId>             # Full alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-s, --state <state>` | Filter by state: `open`, `closed`, `all` (default: `open`) |
| `--base <branch>` | Filter by base branch |
| `--head <branch>` | Filter by head branch |
| `--json` | Output as JSON |

**Examples:**
```bash
cosmic repos pr list repo-123                        # List open PRs
cosmic repos pr list repo-123 --state all            # List all PRs
cosmic repos pr list repo-123 --base main            # PRs targeting main
```

#### `cosmic repos pr get <repoId> <pull_number>`

Get pull request details.

```bash
cosmic repos pr get <repoId> <pull_number>
cosmic repos pr get repo-123 42 --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

#### `cosmic repos pr create <repoId>`

Create a new pull request.

```bash
cosmic repos pr create <repoId>
cosmic repos pr add <repoId>                         # Alias
cosmic repos pr create <repoId> --head feature --base main
```

**Options:**
| Option | Description |
|--------|-------------|
| `-t, --title <title>` | Pull request title |
| `-b, --body <body>` | Pull request description |
| `--head <branch>` | Head branch (source, where changes are) |
| `--base <branch>` | Base branch (target, where changes go) |
| `--draft` | Create as draft PR |
| `--json` | Output as JSON |

**Examples:**
```bash
# Interactive mode
cosmic repos pr create repo-123

# With all options
cosmic repos pr create repo-123 \
  --title "Add new feature" \
  --body "This PR adds..." \
  --head feature-branch \
  --base main

# Create draft PR
cosmic repos pr create repo-123 --draft
```

#### `cosmic repos pr merge <repoId> <pull_number>`

Merge a pull request.

```bash
cosmic repos pr merge <repoId> <pull_number>
cosmic repos pr merge repo-123 42
cosmic repos pr merge repo-123 42 --method squash
```

**Options:**
| Option | Description |
|--------|-------------|
| `-m, --method <method>` | Merge method: `merge`, `squash`, `rebase` (default: `merge`) |
| `--title <title>` | Commit title for merge |
| `--message <message>` | Commit message for merge |
| `-f, --force` | Skip confirmation |

**Examples:**
```bash
# Standard merge
cosmic repos pr merge repo-123 42

# Squash merge
cosmic repos pr merge repo-123 42 --method squash

# With custom commit message
cosmic repos pr merge repo-123 42 \
  --title "Feature: Add dark mode" \
  --message "Adds dark mode support with theme toggle"
```

#### `cosmic repos pr close <repoId> <pull_number>`

Close a pull request without merging.

```bash
cosmic repos pr close <repoId> <pull_number>
cosmic repos pr close repo-123 42
cosmic repos pr close repo-123 42 --force            # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |

---

## Deployments

### `cosmic deploy start`

Deploy a repository to Vercel.

```bash
cosmic deploy start <repositoryId>
cosmic deploy trigger <repositoryId>         # Alias
cosmic deploy start <repositoryId> --branch main   # Deploy from specific branch (repos with existing Vercel project)
```

**Options:**
| Option | Description |
|--------|-------------|
| `-w, --watch` | Watch deployment progress until complete |
| `-b, --branch <branch>` | Branch to deploy (for repos with existing Vercel project; uses redeploy API) |
| `--json` | Output as JSON |

### `cosmic deploy redeploy`

Redeploy a repository with optional branch selection. Use when the repository already has a Vercel project and you want to trigger a new deployment from a specific branch.

```bash
cosmic deploy redeploy <repositoryId>              # Interactive branch selection
cosmic deploy redeploy <repositoryId> -b main      # Redeploy from main branch
cosmic deploy redeploy <repositoryId> --branch develop --watch
```

**Options:**
| Option | Description |
|--------|-------------|
| `-b, --branch <branch>` | Branch to deploy from (skips interactive selection) |
| `-w, --watch` | Watch deployment progress until complete |
| `--json` | Output as JSON |

### `cosmic deploy list`

List deployments for a repository.

```bash
cosmic deploy list <repositoryId>
cosmic deploy ls <repositoryId>              # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-n, --limit <n>` | Number of deployments to show (default: 10) |
| `--json` | Output as JSON |

### `cosmic deploy logs`

Get deployment logs.

```bash
cosmic deploy logs <deploymentId>
cosmic deploy logs <deploymentId> --follow   # Stream logs in real-time
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --follow` | Follow/stream logs |
| `--json` | Output as JSON |

### `cosmic deploy cancel`

Cancel an in-progress deployment.

```bash
cosmic deploy cancel <repositoryId> <deploymentId>
cosmic deploy cancel <repoId> <deploymentId> --force  # Skip confirmation
```

---

## Webhooks

### `cosmic webhooks list`

List webhooks in current bucket.

```bash
cosmic webhooks list
cosmic webhooks ls                           # Alias
cosmic wh list                               # Short alias
cosmic webhooks list --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic webhooks get`

Get webhook details.

```bash
cosmic webhooks get <id>
cosmic webhooks get <id> --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic webhooks create`

Create a new webhook.

```bash
cosmic webhooks create                       # Interactive mode
cosmic webhooks add                          # Alias
cosmic webhooks create \
  --title "Notify on publish" \
  --endpoint https://example.com/webhook \
  --resource objects \
  --events created,edited,deleted
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | Webhook title |
| `--endpoint <url>` | Endpoint URL to receive events |
| `--resource <type>` | Resource type: `objects`, `media`, `merge_request` |
| `--events <events>` | Events to listen for (comma-separated: `created`, `edited`, `deleted`, `completed`) |
| `--object-types <types>` | Object type filters (comma-separated) |
| `--payload` | Include full payload in webhook |
| `--props <props>` | Properties to include in payload |
| `--json` | Output as JSON |

### `cosmic webhooks update`

Update a webhook.

```bash
cosmic webhooks update <id> --endpoint https://new-url.com/hook
cosmic webhooks edit <id> --events created,edited    # Alias
cosmic webhooks update <id> --title "New Name" --no-payload
```

**Options:**
| Option | Description |
|--------|-------------|
| `--title <title>` | New title |
| `--endpoint <url>` | New endpoint URL |
| `--resource <type>` | New resource type |
| `--events <events>` | New events (comma-separated) |
| `--object-types <types>` | New object type filters (comma-separated) |
| `--payload` | Enable payload |
| `--no-payload` | Disable payload |
| `--props <props>` | Properties to include in payload |
| `--json` | Output as JSON |

### `cosmic webhooks delete`

Delete a webhook.

```bash
cosmic webhooks delete <id>
cosmic webhooks rm <id>                      # Alias
cosmic webhooks delete <id> --force          # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |

---

## Team

Manage project team members. Requires a project to be selected (use `cosmic cd` to navigate to a project).

### `cosmic team list`

List team members in the current project.

```bash
cosmic team list
cosmic team ls                               # Alias
cosmic team list --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic team add`

Add a team member to the project.

```bash
cosmic team add user@example.com             # Interactive role selection
cosmic team add user@example.com --role admin
cosmic team add user@example.com -r manager
cosmic team add user@example.com --role user --bucket-role editor
cosmic team add user@example.com --role user --bucket-role contributor --object-types posts --draft-only
```

**Options:**
| Option | Description |
|--------|-------------|
| `-r, --role <role>` | Project role: `admin`, `manager`, `user` |
| `--bucket-role <role>` | Bucket role when `--role` is `user`: `admin`, `developer`, `editor`, `contributor` |
| `--bucket <slug>` | Bucket slug or id for a user invite. Defaults to the current bucket |
| `--draft-only` | Restrict a user to drafts |
| `--object-types <types>` | Object type slugs for a contributor, comma-separated |
| `--json` | Output as JSON |

`--role user` requires `--bucket-role`. Scripts that pass `--json` must also pass the bucket flags. The CLI does not grant Admin when those flags are missing.

**Roles:**
| Role | Description |
|------|-------------|
| `admin` | Full access to the project |
| `manager` | Manage content and settings |
| `user` | Content access based on bucket roles |

**Bucket roles:**
| Role | Description |
|------|-------------|
| `admin` | Full access to the bucket |
| `developer` | Content and schema |
| `editor` | Create and publish content |
| `contributor` | Drafts for the object types in `--object-types` |

### `cosmic team update`

Update a team member's role.

```bash
cosmic team update <userId> --role admin
cosmic team edit <userId> -r user --bucket-role editor            # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-r, --role <role>` | New project role: `admin`, `manager`, `user` |
| `--bucket-role <role>` | Bucket role when `--role` is `user`: `admin`, `developer`, `editor`, `contributor` |
| `--bucket <slug>` | Bucket slug or id for a user role. Defaults to the current bucket |
| `--draft-only` | Restrict a user to drafts |
| `--object-types <types>` | Object type slugs for a contributor, comma-separated |
| `--json` | Output as JSON |

### `cosmic team remove`

Remove a team member from the project.

```bash
cosmic team remove <userId>
cosmic team rm <userId>                      # Alias
cosmic team remove <userId> --force          # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |
| `--json` | Output as JSON |

---

## Domains

Manage domains and DNS records.

### `cosmic domains list`

List all domains.

```bash
cosmic domains list
cosmic domains ls                            # Alias
cosmic domains list --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic domains get`

Get domain details.

```bash
cosmic domains get <id>
cosmic domains get <id> --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic domains search`

Search for available domain names.

```bash
cosmic domains search example.com
cosmic domains search mysite --limit 20
```

**Options:**
| Option | Description |
|--------|-------------|
| `-l, --limit <n>` | Limit results |
| `--json` | Output as JSON |

### `cosmic domains import`

Import an external domain (one you already own).

```bash
cosmic domains import example.com
cosmic domains import example.com --description "Main website"
```

**Options:**
| Option | Description |
|--------|-------------|
| `-d, --description <text>` | Domain description |
| `--json` | Output as JSON |

### `cosmic domains connect`

Connect a domain to a deployed repository.

```bash
cosmic domains connect <id> --repo <repoId>
cosmic domains connect <id> --repo <repoId> --redirect https://www.example.com
cosmic domains connect <id> -r <repoId> --redirect-code 302
```

**Options:**
| Option | Description |
|--------|-------------|
| `-r, --repo <repoId>` | Repository ID to connect |
| `--redirect <url>` | Redirect URL |
| `--redirect-code <code>` | Redirect status code: `301`, `302`, `307`, `308` |
| `--json` | Output as JSON |

### `cosmic domains disconnect`

Disconnect a domain from a repository.

```bash
cosmic domains disconnect <id> --repo <repoId>
cosmic domains disconnect <id> -r <repoId>
```

**Options:**
| Option | Description |
|--------|-------------|
| `-r, --repo <repoId>` | Repository ID to disconnect |

### `cosmic domains delete`

Delete a domain.

```bash
cosmic domains delete <id>
cosmic domains rm <id>                       # Alias
cosmic domains delete <id> --force           # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |

### DNS Records

Manage DNS records for a domain.

#### `cosmic domains dns list`

List DNS records for a domain.

```bash
cosmic domains dns list <domainId>
cosmic domains dns ls <domainId>             # Alias
cosmic domains dns list <domainId> --json
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

#### `cosmic domains dns add`

Add a DNS record.

```bash
cosmic domains dns add <domainId>                                   # Interactive
cosmic domains dns add <domainId> -t A -n @ -v 76.76.21.21
cosmic domains dns add <domainId> -t CNAME -n www -v example.com
cosmic domains dns add <domainId> -t TXT -n @ -v "v=spf1 ..." --ttl 3600
```

**Options:**
| Option | Description |
|--------|-------------|
| `-t, --type <type>` | Record type: `A`, `AAAA`, `CNAME`, `MX`, `TXT`, `SRV`, `NS` |
| `-n, --name <name>` | Record name |
| `-v, --value <value>` | Record value |
| `--ttl <seconds>` | TTL in seconds (60-86400) |
| `--comment <text>` | Record comment |
| `--json` | Output as JSON |

#### `cosmic domains dns update`

Update a DNS record.

```bash
cosmic domains dns update <domainId> <recordId> --value 1.2.3.4
cosmic domains dns edit <domainId> <recordId> --ttl 3600    # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-t, --type <type>` | New record type |
| `-n, --name <name>` | New record name |
| `-v, --value <value>` | New record value |
| `--ttl <seconds>` | New TTL |
| `--comment <text>` | New comment |
| `--json` | Output as JSON |

#### `cosmic domains dns delete`

Delete a DNS record.

```bash
cosmic domains dns delete <domainId> <recordId>
cosmic domains dns rm <domainId> <recordId>            # Alias
cosmic domains dns delete <domainId> <recordId> -f     # Skip confirmation
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --force` | Skip confirmation |

---

## Workflows

### `cosmic workflows list`

List workflows.

```bash
cosmic workflows list
cosmic workflows ls                          # Alias
cosmic wf list                               # Short alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-s, --status <status>` | Filter by status (`active`, `draft`, `paused`) |
| `--schedule-type <type>` | Filter by schedule type (`manual`, `scheduled`, `event`) |
| `-l, --limit <n>` | Limit results |
| `--json` | Output as JSON |

### `cosmic workflows get`

Get workflow details.

```bash
cosmic workflows get <id>
cosmic workflows get <id> --json
```

### `cosmic workflows create`

Create a new workflow. Every step runs a team agent, so create one first with `cosmic agents create --type team`.

```bash
cosmic workflows create
cosmic workflows create --name "My Workflow" --agent <agentId>
cosmic workflows add                         # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-n, --name <name>` | Workflow name |
| `-d, --description <desc>` | Description |
| `-a, --agent <agentId>` | Team agent ID for the first step |
| `--schedule-type <type>` | Schedule type (`manual`, `scheduled`, `event`) |
| `--status <status>` | Initial status (`draft`, `active`, `paused`) |
| `--json` | Output as JSON |

### `cosmic workflows add-step`

Add an agent as a step to an existing workflow.

```bash
cosmic workflows add-step <workflowId>
cosmic workflows add-step <workflowId> --agent <agentId>
```

**Options:**
| Option | Description |
|--------|-------------|
| `-a, --agent <agentId>` | Team agent ID to add |
| `--json` | Output as JSON |

### `cosmic workflows remove-step`

Remove a step from a workflow.

```bash
cosmic workflows remove-step <workflowId>
cosmic workflows remove-step <workflowId> --step 2
```

**Options:**
| Option | Description |
|--------|-------------|
| `-s, --step <n>` | Step number to remove (1-based) |
| `-f, --force` | Skip confirmation |
| `--json` | Output as JSON |

### `cosmic workflows run`

Execute a workflow.

```bash
cosmic workflows run <id>
cosmic workflows execute <id>                # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-i, --inputs <json>` | User inputs as JSON string |
| `--json` | Output as JSON |

### `cosmic workflows delete`

Delete a workflow.

```bash
cosmic workflows delete <id>
cosmic workflows rm <id>                     # Alias
cosmic workflows delete <id> --force         # Skip confirmation
```

### `cosmic workflows executions`

List or get execution details.

```bash
cosmic workflows executions                  # List all executions
cosmic workflows executions <executionId>    # Get specific execution
cosmic workflows exec <executionId>          # Alias
cosmic workflows executions <execId> --watch # Watch until complete
```

**Options (for listing):**
| Option | Description |
|--------|-------------|
| `-w, --workflow-id <id>` | Filter by workflow ID |
| `-s, --status <status>` | Filter by status |
| `-l, --limit <n>` | Limit results (default: 20) |
| `--watch` | Watch execution and poll until complete |
| `--json` | Output as JSON |

### `cosmic workflows cancel`

Cancel a running execution.

```bash
cosmic workflows cancel <executionId>
```

---

## Agents

### `cosmic agents list`

List agents in current bucket.

```bash
cosmic agents list
cosmic agents ls                             # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `--json` | Output as JSON |

### `cosmic agents get`

Get agent details.

```bash
cosmic agents get <id>
cosmic agents get <id> --json
```

### `cosmic agents create`

Create a new agent.

```bash
cosmic agents create --name "Editor" --prompt "Help edit posts"
cosmic agents create --capabilities cms_read,cms_write
cosmic agents add --type repo                # Alias, older repository type
```

**Options:**
| Option | Description |
|--------|-------------|
| `-t, --type <type>` | Agent type. Defaults to `team`. Older types `content`, `repository` (or `code`/`repo`), and `computer_use` still work |
| `-n, --name <name>` | Agent name |
| `-p, --prompt <prompt>` | Agent prompt/instructions |
| `-m, --model <model>` | AI model (default: opus-5.6 for team/content/repo, haiku-5.5 for computer_use) |
| `--capabilities <list>` | Team agent capabilities, comma-separated (default: `cms_read`) |
| `-e, --emoji <emoji>` | Agent emoji |
| `--repository-id <id>` | Repository ID (for repository type) |
| `--base-branch <branch>` | Base branch (for repository type) |
| `--start-url <url>` | Start URL (for computer_use type) |
| `--goal <goal>` | Goal description (for computer_use type) |
| `--auth-session <id>` | Pre-captured auth session ID (for computer_use type) |
| `--types <types>` | Object type slugs for context (comma-separated) |
| `-l, --links <urls>` | External URLs for context (comma-separated) |
| `--objects-limit <n>` | Max objects per type for context (default: 100) |
| `--objects-depth <n>` | Object depth for nested metafields (default: 1) |
| `--email-notifications` | Enable email notifications |
| `--require-approval` | Require approval before execution |
| `--schedule` | Enable scheduled runs |
| `--schedule-type <type>` | `once` or `recurring` (default: recurring) |
| `--schedule-frequency <freq>` | `hourly`, `daily`, `weekly`, `monthly` (default: daily) |
| `--timezone <tz>` | Timezone for schedule (default: UTC) |
| `--run` | Run immediately after creation |
| `--json` | Output as JSON |

### `cosmic agents run`

Run an agent.

```bash
cosmic agents run <id>
cosmic agents run <id> --prompt "Override prompt"
```

**Options:**
| Option | Description |
|--------|-------------|
| `-p, --prompt <prompt>` | Override the agent's prompt |
| `--json` | Output as JSON |

### `cosmic agents follow-up`

Add a follow-up task to continue work on the same branch.

```bash
cosmic agents follow-up <agentId>
cosmic agents followup <agentId>             # Alias
cosmic agents follow-up <agentId> --prompt "Continue with..."
```

**Options:**
| Option | Description |
|--------|-------------|
| `-p, --prompt <prompt>` | Follow-up instructions |
| `--json` | Output as JSON |

### `cosmic agents pr`

Create a pull request from agent's work.

```bash
cosmic agents pr <agentId>
cosmic agents pull-request <agentId>         # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-t, --title <title>` | PR title |
| `-b, --body <body>` | PR description |
| `--json` | Output as JSON |

### `cosmic agents approve`

Approve and execute pending operations for an execution.

```bash
cosmic agents approve <agentId> <executionId>
cosmic agents approve <agentId> <execId> --all    # Approve without confirmation
cosmic agents approve <agentId> <execId> --skip   # Skip and mark complete
```

**Options:**
| Option | Description |
|--------|-------------|
| `-y, --all` | Approve all operations without confirmation |
| `--skip` | Skip operations and mark execution as complete |
| `--json` | Output as JSON |

### `cosmic agents delete`

Delete an agent.

```bash
cosmic agents delete <id>
cosmic agents rm <id>                        # Alias
cosmic agents delete <id> --force            # Skip confirmation
```

### `cosmic agents executions`

List or get agent execution details.

```bash
cosmic agents executions <agentId>                    # List executions
cosmic agents executions <agentId> <executionId>      # Get specific
cosmic agents exec <agentId> <execId>                 # Alias
cosmic agents executions <agentId> <execId> --watch   # Poll until complete
```

**Options:**
| Option | Description |
|--------|-------------|
| `-w, --watch` | Watch execution and poll until complete |
| `--json` | Output as JSON |

### `cosmic agents capture-auth`

Capture authentication from local browser for computer use agents.

```bash
cosmic agents capture-auth --url https://example.com/login
```

Opens a browser window. Log in to the site, then click "Done - Capture Auth" in the banner. Returns a session ID to use with `--auth-session` when creating agents.

**Options:**
| Option | Description |
|--------|-------------|
| `-u, --url <url>` | **Required.** URL to authenticate on |
| `-l, --label <label>` | Label for this auth session |
| `--timeout <seconds>` | Timeout in seconds (default: 600) |
| `--json` | Output as JSON |

---

## AI Generation

### `cosmic ai generate`

Generate text from a prompt with streaming output.

```bash
cosmic ai generate "Write a blog post about AI"
cosmic ai gen "Your prompt"                  # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-m, --model <model>` | AI model to use |
| `--max-tokens <n>` | Maximum tokens to generate |
| `--temperature <n>` | Temperature (0-2) |
| `-s, --system <prompt>` | System prompt, prepended to the request |
| `--json` | Output as JSON |

### `cosmic ai image`

Generate an image from a prompt.

```bash
cosmic ai image "A sunset over mountains"
cosmic ai img "Your prompt"                  # Alias
```

**Options:**
| Option | Description |
|--------|-------------|
| `-f, --folder <folder>` | Target folder in media library |
| `-a, --alt-text <text>` | Alt text for the image |
| `--json` | Output as JSON |

### `cosmic ai audio`

Generate audio from text using AI text-to-speech. The generated audio file is uploaded to your media library.

```bash
cosmic ai audio "Welcome to our podcast"
cosmic ai audio "Hello world" --voice=alloy    # Specify voice
cosmic ai audio "text" --model=tts-1-hd        # High-definition model
cosmic ai audio "text" --folder=audio           # Save to folder
```

**Options:**
| Option | Description |
|--------|-------------|
| `-v, --voice <voice>` | Voice to use: `alloy`, `ash`, `coral`, `echo`, `fable`, `nova`, `onyx`, `sage`, `shimmer` (default: `nova`) |
| `-m, --model <model>` | TTS model: `tts-1`, `tts-1-hd` (default: `tts-1`) |
| `-f, --folder <folder>` | Target folder in media library |
| `--json` | Output as JSON |

### `cosmic ai chat`

Deprecated. Use `cosmic ai generate --system`. The command still runs and prints that notice on stderr.

---

## Interactive Chat

### `cosmic chat`

Start interactive AI chat session.

```bash
cosmic chat                    # Default ask mode (read-only)
cosmic content                 # Content mode (can modify content)
cosmic build                   # Build mode (generate apps)
cosmic update                  # Repository mode (code changes)
cosmic update my-repo          # Repo mode with specific repo
cosmic automate                # Automation mode (create agents & workflows)
```

`chat --content`, `--build`, `--repo`, and `--automate` still work. Prefer the shortcut commands above.

**Options:**
| Option | Description |
|--------|-------------|
| `-m, --model <model>` | AI model to use |
| `--ask` | Ask mode - read-only questions |
| `--branch <branch>` | Branch to use in repo mode |
| `-p, --prompt <prompt>` | Start with initial prompt |
| `-t, --types <types>` | Object type slugs to include (comma-separated) |
| `-l, --links <urls>` | External URLs to include (comma-separated) |
| `--objects-limit <n>` | Max objects per type (default: 10 content, 100 build) |
| `--objects-depth <n>` | Object depth for nested metafields (default: 1) |

### Chat Commands

Inside chat mode:

| Command | Description |
|---------|-------------|
| `exit`, `quit` | Exit chat mode |
| `clear` | Clear conversation history |
| `context` | Show current context |
| `help` | Show available commands |

---

## Shortcut Commands

### `cosmic content`

Shortcut for content mode chat.

```bash
cosmic content                               # Start content chat
cosmic content -p "Create 5 blog posts"      # With initial prompt
cosmic content --types posts,authors         # Include object types
cosmic content --ask                         # Read-only mode
```

**Options:**
| Option | Description |
|--------|-------------|
| `-m, --model <model>` | AI model to use |
| `-p, --prompt <prompt>` | Initial prompt |
| `-a, --ask` | Ask mode (read-only) |
| `-t, --types <types>` | Object types to include |
| `-l, --links <urls>` | External URLs to include |
| `--objects-limit <n>` | Max objects per type |
| `--objects-depth <n>` | Nested metafield depth |

### `cosmic build`

Shortcut for build mode chat.

```bash
cosmic build                                 # Start build chat
cosmic build -p "A blog with dark mode"      # With description
cosmic build --types posts                   # Include content context
cosmic build --ask                           # Ask without generating

# No prompts: create the repository, deploy, and exit
cosmic build -p "A recipe blog" --repo-name recipe-blog --yes

# Only save the files locally
cosmic build -p "A recipe blog" --no-repo --output ./recipe-blog
```

With `--prompt` and `--yes`, or without a terminal, `build` asks nothing. It exits 0 when the app is ready and 1 when a step failed. Without a terminal, creating a repository needs `--yes`. If the repository cannot be created, the files are saved in a new folder.

Without a connected GitHub account, the repository is public under Cosmic's GitHub organization. Connect yours at https://app.cosmicjs.com/auth/github.

**Options:**
| Option | Description |
|--------|-------------|
| `-m, --model <model>` | AI model to use |
| `-p, --prompt <prompt>` | App description |
| `-a, --ask` | Ask mode (questions only) |
| `-t, --types <types>` | Object types to include |
| `-l, --links <urls>` | External URLs to include |
| `--repo-name <name>` | Repository name (default: from the app name) |
| `--private` | Create a private repository (needs a connected GitHub account) |
| `--no-deploy` | Create the repository without deploying |
| `--no-repo` | Only save the generated files locally |
| `-o, --output <dir>` | Save the generated files in this folder |
| `--with-content` | Add the generated content to the bucket without asking |
| `--objects-limit <n>` | Max objects per type |
| `--objects-depth <n>` | Nested metafield depth |

### `cosmic update`

Shortcut for repository update mode.

```bash
cosmic update                                # Select repo interactively
cosmic update my-repo                        # Specify repo name
cosmic update my-repo -b feature-branch      # Specify branch
cosmic update -p "Add dark mode support"     # With instructions
cosmic update --ask                          # Explore code without changes
```

**Options:**
| Option | Description |
|--------|-------------|
| `-m, --model <model>` | AI model to use |
| `-b, --branch <branch>` | Branch to update (default: main) |
| `-p, --prompt <prompt>` | Change description |
| `-a, --ask` | Ask mode (explore only) |
| `-t, --types <types>` | Object types to include |
| `-l, --links <urls>` | External URLs to include |
| `--objects-limit <n>` | Max objects per type |
| `--objects-depth <n>` | Nested metafield depth |

### `cosmic automate`

Shortcut for automation mode chat. Create AI agents and workflows with natural language. Agents it creates are team agents, and each workflow step runs a saved agent.

```bash
cosmic automate                                # Start automate chat
cosmic automate -p "Create a weekly content agent"  # With initial prompt
cosmic automate --ask                          # Ask about automation without creating
```

**Options:**
| Option | Description |
|--------|-------------|
| `-m, --model <model>` | AI model to use |
| `-p, --prompt <prompt>` | Describe what you want to automate |
| `-a, --ask` | Ask mode (questions without creating anything) |

---

## Configuration

### `cosmic config get`

Get configuration values.

```bash
cosmic config get                            # Show all config
cosmic config get defaultModel               # Get specific value
```

### `cosmic config set`

Set configuration values.

```bash
cosmic config set defaultModel gpt-5
cosmic config set apiUrl https://custom-api.example.com
cosmic config set sdkUrl http://localhost:8080/v3
```

### Configuration Options

| Option | Description |
|--------|-------------|
| `defaultModel` | Default AI model for generation |
| `apiUrl` | Custom API URL |
| `sdkUrl` | Custom SDK URL (for local development) |
| `currentWorkspace` | Current workspace slug |
| `currentProject` | Current project slug |
| `currentBucket` | Current bucket slug |

### Configuration Files

Configuration is stored in `~/.cosmic/`:

| File | Contents |
|------|----------|
| `config.json` | Settings (context, default model, etc.) |
| `credentials.json` | Authentication tokens |

---

## Command Aliases

Many commands have short aliases for convenience:

| Command | Aliases |
|---------|---------|
| `shell` | `sh` |
| `list` | `ls` |
| `delete` | `rm` |
| `create` | `add` |
| `update` | `edit` |
| `objects` | `obj` |
| `webhooks` | `wh` |
| `workflows` | `wf` |
| `repositories` | `repos` |
| `duplicate` | `dup` |
| `executions` | `exec` |
| `generate` | `gen` |
| `image` | `img` |
| `follow-up` | `followup` |
| `pr` | `pull-request` |

### Agent Type Aliases

| Type | Aliases |
|------|---------|
| `repository` | `code`, `repo` |

---

## Examples

### Clone Repository for Local Development

```bash
# Clone a connected repository with auto-configured environment
cosmic repos clone                     # Interactive - select from connected repos
cosmic repos clone my-repo-id          # By repository ID  
cosmic repos clone https://github.com/user/my-app  # By URL

# The clone command automatically:
# 1. Clones the repo to your local machine
# 2. Creates .env with your Cosmic API keys:
#    - COSMIC_BUCKET_SLUG
#    - COSMIC_READ_KEY  
#    - COSMIC_WRITE_KEY
#    - NEXT_PUBLIC_COSMIC_BUCKET_SLUG (for Next.js)
#    - NEXT_PUBLIC_COSMIC_READ_KEY (for Next.js)

# Start developing immediately
cd my-app
npm install
npm run dev
```

### Complete App Workflow (Full Walkthrough)

```bash
# 1. Login to Cosmic
cosmic login

# 2. Create a new project with AI-generated content model
cosmic projects create
# Follow prompts:
#   - Project title: "Recipe Blog"
#   - How to start: "Use AI to generate content model"
#   - Describe: "A recipe blog with recipes, categories, and authors"
# AI creates object types and sample content automatically

# 3. Verify your content
cosmic ls                              # See your project
cosmic cd <project-id>                 # Navigate into it
cosmic ls                              # See the bucket
cosmic cd <bucket-slug>                # Navigate into bucket
cosmic objects list                    # See generated content

# 4. Generate more content with AI
cosmic content -p "Create 10 more recipes with hero images"

# 5. Build an app from your content
cosmic build -p "A modern recipe blog using Next.js with search, 
category filtering, and a beautiful grid layout"
# AI generates complete app code and creates GitHub repo

# 6. List your repos and deploy
cosmic repos list                      # Find repo ID
cosmic deploy start <repoId> --watch   # Deploy to Vercel
# ✓ Deployment ready: https://recipe-blog-xyz.vercel.app

# 7. Clone locally for development
cosmic repos clone <repoId>            # Clone with .env auto-configured
cd recipe-blog
npm install
npm run dev                            # Start local development

# 8. Make updates to the app
cosmic update <repoName> -p "Add a favorites feature where users can 
save recipes to localStorage, and add dark mode support"
# AI modifies the code in your repo

# 9. Watch the agent work
cosmic agents executions <agentId> --watch

# 10. Review and create a PR
cosmic agents pr <agentId>
# ✓ PR created: https://github.com/user/recipe-blog/pull/1

# 11. Merge and redeploy
# After reviewing/merging the PR:
cosmic deploy redeploy <repoId> --branch main --watch
# Or: cosmic deploy start <repoId> --branch main --watch
```

### Automated Content Pipeline

```bash
# Create agents
cosmic agents create --name "Writer" --capabilities cms_read,cms_write \
  --prompt "Write engaging blog posts" --run

cosmic agents create --name "Editor" --capabilities cms_read,cms_write \
  --prompt "Edit and improve blog posts"

# Create workflow
cosmic workflows create --name "Content Pipeline" --agent <writerId>
cosmic workflows add-step <workflowId> --agent <editorId>

# Execute
cosmic workflows run <workflowId>
```

### Computer Use with Auth

```bash
# Capture auth session
cosmic agents capture-auth --url https://dashboard.example.com/login

# Create agent with auth
cosmic agents create \
  --type computer_use \
  --name "Dashboard Bot" \
  --start-url "https://dashboard.example.com" \
  --prompt "Screenshot the weekly metrics and summarize them" \
  --auth-session <sessionId> \
  --schedule \
  --schedule-frequency daily

# Check executions
cosmic agents executions <agentId> --watch
```
