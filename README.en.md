<p align="center">
  <img src="icon.png" width="84" height="84" alt="dsh-heipm">
</p>

<h1 align="center">dsh-heipm</h1>

<p align="center">A DSH project manager: constraints, skills, experience cards and quest trees in one place — shared context for you and your agent.</p>

<p align="center">
  <a href="https://www.npmjs.com/package/dsh-heipm"><img src="https://img.shields.io/npm/v/dsh-heipm?style=flat&amp;labelColor=475569&amp;color=7c3aed" alt="npm version"></a>
  <a href="https://github.com/heiqisangx-crypto/dsh-heipm/releases"><img src="https://img.shields.io/github/v/release/heiqisangx-crypto/dsh-heipm?include_prereleases&amp;label=release&amp;style=flat&amp;labelColor=475569&amp;color=f59e0b" alt="GitHub release"></a>
  <a href="https://github.com/heiqisangx-crypto/dsh-heipm/blob/main/LICENSE"><img src="https://img.shields.io/github/license/heiqisangx-crypto/dsh-heipm?label=license&amp;style=flat&amp;labelColor=475569&amp;color=10b981" alt="License: MIT"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/Node-%5E22.19%20%7C%20%3E%3D24-339933?style=flat&amp;labelColor=475569&amp;logo=nodedotjs&amp;logoColor=white" alt="Node ^22.19 or >=24"></a>
  <a href="#installation"><img src="https://img.shields.io/badge/DSH-0.2.x%20%7C%200.3.x-2563eb?style=flat&amp;labelColor=475569" alt="DSH 0.2.x or 0.3.x"></a>
</p>

<p align="center"><a href="README.md">中文</a> · <strong>English</strong></p>

[Highlights](#highlights) · [Features](#features) · [Screenshots](#screenshots) · [Installation](#installation) · [Configuration](#configuration) · [Data and migration](#data-and-migration) · [Security](#security) · [Development](#development) · [Compatibility](#compatibility) · [Credits](#credits)

## Highlights

dsh-heipm is a project manager that runs inside DeepSeek Harness (DSH). Constraints, skills, hard-won lessons and progress are easily scattered once a session closes; dsh-heipm keeps them in your project and brings them back into one panel, so the human and the agent share the same project context. Lessons you apply get distilled into reusable knowledge cards and looked up again before the next task starts.

- **See the whole project at a glance**: constraints, skills, knowledge cards and quest lists in one panel, with fuzzy search, per-section refresh and UI zoom.
- **A task tree stored in SQLite**: one database per project, with nested subtasks, five explicit states, acceptance evidence and suspension reasons. `quest_read` and `quest_write` let agents read and write precisely instead of overwriting whole files.
- **Experience that compounds**: global knowledge cards are shared across projects and support multi-tag retrieval, outcome reports and health metrics. New pitfalls, card fixes and tool issues flow into the **Feedback Center** with a full audit trail; card-related tickets written by the agent are repaired and archived in the same turn, without waiting for the user to ask.
- **A calmer session UI**: optional sub-plugins fold reasoning, tool calls and injected context into an icon strip, restyle conversation tables, and ask the model to think in Simplified Chinese.
- **File-first and controllable**: zero third-party runtime dependencies, tasks stored with Node's built-in `node:sqlite`, version-checked saves, every optional sub-plugin can be disabled, and fragile UI features have a one-line kill switch.

## Features

### Project workspace

| Capability | Current behaviour |
| --- | --- |
| Projects | Reads registered projects from the DSH workspace registry and also lists DSH global and shared global scopes. Subsequence fuzzy search by name, path and id; `/` focuses, `Esc` clears. Drag column edges to resize; `Ctrl/Cmd + wheel`, `+` / `-` / `0` zoom between 75% and 200%, remembered in browser local storage. |
| Constraints | View and edit each project's root `AGENTS.md` plus the DSH global and shared global `AGENTS.md`. Line-numbered editor, `Ctrl+S` save, revert, delete confirmation; saves carry a version, stale conflicts return 409, and the limit is 512 KB per file. |
| Skills | Read-only scan of `.dsh/skills`, `skills/` and `.agents/skills`, showing name, front-matter description and source path. |
| Auto refresh | While the panel is in the foreground it checks fingerprints about every 3 seconds. Clicking a section refreshes only that module; switching projects refreshes the whole project. External edits to constraints, skills, card store or quest database show up automatically; a constraint you are editing only shows a Reload notice and never overwrites your draft. |
| Workspace context menu | Right-click a workspace row in the DSH sidebar for **Open project root / Rename / Delete workspace**. Rename only changes the display name; delete only unregisters the workspace from DSH and keeps its directory, files and sessions. |

### Quest list

Each project has its own **project-local** `.dsh/dsh-heipm/quest.db`. It is not shared across projects and is not committed to git. The panel, agent tools and prompt rules all work with this same quest tree.

| Leaf state | Panel label | Meaning |
| --- | --- | --- |
| `open` | Not started | Not begun yet, or restored and ready |
| `running` | In progress | Being worked on |
| `awaiting` | Awaiting acceptance | Work is done and evidence is written; waiting for user acceptance. Missing evidence is flagged in red |
| `done` | Done | Only set by the agent after the user accepts |
| `suspended` | Suspended | Explicitly parked by the user; a reason is required and the suspension time is recorded |

- **Tree and derived states**: requirements and task groups can nest to any depth. Intermediate nodes cannot be changed directly; their state is derived from the deepest leaves. All leaves done means done; otherwise prefer running, then awaiting, then open. If every remaining unfinished leaf is suspended, the parent derives to suspended. Reopening or suspending a leaf revokes the done state along its ancestor chain.
- **Pick a state directly**: only clicking a leaf's status box opens the menu; all five states can be chosen freely. Choosing Suspended requires a reason, and the host records the timestamp. Resuming keeps existing evidence and clears the current suspension reason and time. Double-click a title to rename. Create, rename and delete use in-page dialogs with revision checks for concurrent edits.
- **List / cards and tracking**: All Tasks can switch between list and card layouts; card width ranges from 160 to 440 px (240 px by default). Task Tracking holds only the higher-level requirements you are watching; tracked items always stay expanded and tracking always uses the list layout. Layout, width and tracked items are saved in browser local storage.
- **Acceptance evidence**: evidence lives separately in `item.evidence` and is normally a Markdown table of the user's reply / date / elapsed time for each round. The Evidence pill opens a read-only view supporting headings, lists, code blocks, tables, bold text and project images; agents write it through `set_evidence`. Marking a non-done leaf as done in the panel counts as user acceptance; if the experience-flow sub-plugin is enabled it also triggers a retrospective for that task scope.
- **Agent tools**: `quest_read` supports `summary` (default), `pending` (unfinished leaves that can still move across all requirements), `suspended` (parked leaves only), `requirement` (one requirement or its subtree) and `full`, with opt-in completed items, evidence and pagination. `quest_write` offers `add_req`, `add_item`, `set_state` and `set_evidence` for single or batch writes. `add_item` accepts `items` to build a multi-level subtree in one transaction; `remove` still exists, but the workflow reserves deletion for the panel.

### Experience flow

Optional sub-plugin `dsh-heipm-procedures`, **off by default**. It turns proven session practices into knowledge cards reusable across projects and routes unresolved findings to the Feedback Center. Full reference (in Chinese): [procedures/README.md](procedures/README.md).

**Knowledge cards**

- Cards live in a per-user global SQLite store at `~/.dsh/dsh-heipm/procedures.db` and are shared by every project on the machine. Card records are versioned; updates and deletes use the version to prevent concurrent overwrites.
- Filter by primary type, derived group or keyword. No title prefix is required. Untyped legacy cards keep their names and can be found under Unclassified. Open launches a centered modal with rendered Markdown plus applicability scope and hints; it becomes full-screen on narrow windows.
- Create, edit and delete global cards with structured fields for title, scope, triggers, anchors, procedure steps, verification checks, anti-patterns and notes. Saving globally asks for confirmation, bumps the version on success and closes the modal.
- With unsaved changes, Cancel, backdrop clicks and `Esc` first ask **Keep editing / Discard / Save and close**; closing or refreshing the page also warns you.
- Cards from a project's legacy `procedures/` directory can be imported read-only as private drafts without touching the source files. After review a draft can be published globally or rejected; drafts never enter cross-project retrieval directly.

**Feedback Center**

| Queue / type | What it records | How it flows |
| --- | --- | --- |
| Open | All unarchived new-pit, card-fix and tool issues | Live counts in the tab bar. Search by content, card name, tool name, source project or resolution; filter by project, status and last 7 / 30 / 90 days; sort oldest, newest or recently updated; refresh manually |
| New pit `pit` | A pitfall or lesson that is not yet in a knowledge card | Manual resolve or dismiss requires a note. When `proc_card` absorbs it into a card, it is archived automatically and linked to the card version; such auto-archived raw notes are kept read-only. The agent triages every new ticket before its turn ends and writes a card when it qualifies |
| Card fix `cardfix` | Something that needs correcting in an existing card | Open the target card editor from Fix card. Saving the card writes a new version and archives the feedback in the same transaction; saving the wrong card rolls everything back. The agent also applies the fix in the same turn using the returned card id / rev / body and feedbackSeq |
| Tool issue `toolbug` | A fault or unexpected behaviour in plugin tools | Start progress if needed. Resolve requires a fix note or version; dismiss requires a reason. Recorded only for the plugin side; the project workspace agent is not asked to fix it |
| Archived | Resolved or dismissed history | Ordinary archived items can be reopened. Click a row to open the right-hand drawer with summary, related object, source project, state, owner/times and the complete history timeline |

**Agent-side capabilities**

| Tool / entry point | Purpose |
| --- | --- |
| `proc_find` | Targeted retrieval with several short tags; returns card name, scope, procedure steps, verification checks and health. Applicability filtering is supported, and zero matches suggest splitting the tags |
| `proc_card` | Read cards by `name` or `id` and get their `openFeedback`; edit with `create` / `update` / `save` / `set` / `patch` (`patch` returns a field-level `changes` receipt); archive several pit / cardfix tickets in one save with `feedbackSeqs` (legacy `feedbackSeq` and `inbox` snapshots still work); maintenance reads with `maintenance:true` stay out of adoption stats; review private drafts (`review-pending`), publish or reject them; export, diff and re-import |
| `proc_report` | Report `success` / `fail` / `worse` / `skip` with a reason and step count for a card; maintain health and first-run baselines. Check `pending` before delivery, and batch-confirm maintenance reads with `readSeqs` on `skip` |
| `proc_feedback_list` | Unified project feedback inventory across pit / cardfix / toolbug, open items by default; returns stable `seq`, `kind`, `cardId`, `cardName`, `text` and `createdAt` for `feedbackSeqs` archiving |
| `proc_inbox_add` / `proc_inbox_list` | Record feedback (new pits, card fixes and tool issues with duplicate detection and a read-only snapshot). `proc_inbox_list` is the legacy pit-only snapshot view. A cardfix reply includes the current card and feedbackSeq so the agent can fix it in the same turn; a pit reply requires same-turn triage |
| `procedures-writing` skill | Loaded on demand for card-writing criteria, categories, scope, field requirements and legacy review rules |
| Slash commands | `/proc-find` lookup, `/proc-scan` mine past sessions for lessons, `/proc-audit` static card-store audit, `/proc-review` usage by review window, `/proc-stats` freshness/hit rate/success rate/efficiency, `/proc-probe` check which cards a task phrase triggers, and `/proc-accept confirm [task or requirement id / session]` to start a retrospective only after explicit user acceptance |

- Every turn should look up cards by task phase, follow the card, verify the result and report honestly; new pitfalls are recorded immediately. **Card-library tickets are closed in the same turn**: cardfix is updated immediately with the returned card and feedbackSeq, and pit is triaged before the reply (historical leftovers are not scanned); toolbug is left to the plugin side. A card succeeds according to whether its prescribed workflow actually completed; whether the task ultimately ends done or suspended does not change card success.
- Storage defaults to `sqlite`. Sub-plugin option `storage` or environment variable `HEIPM_PROCEDURES_STORAGE` can switch to the legacy Markdown compatibility mode (`_inbox.md`, `_toolbugs.md` and so on). Optional context-injection and observation switches are off by default and are intended for advanced users studying retrieval quality.

### Session experience

| Feature | Current behaviour |
| --- | --- |
| UI beautification | Optional `dsh-heipm-ui-beautify`, off by default. Adds rounded corners, borders, zebra stripes and expand/collapse to wide conversation tables; colours follow the heipm style settings. |
| Process shelf | Folds reasoning, tool calls and injected system context into an icon strip. Selecting an icon shows that step's original content **inline below**, open by default with no duplicate heading, keeping native controls. The detail box is about 20 lines tall and scrolls internally; previous, next and follow-current-step remain available, the shelf collapses when a turn ends and icons can reopen it. Elapsed time appears only for steps actually observed going from running to stopped; tool names and per-turn usage are optional, and reduced-motion settings are respected. |
| Style settings | **heipm style** in the settings dialog: accent, panel background, card background, ink, secondary text, border colour and corner radius (0–24 px, default 10). Empty values follow host tokens; colours must be `#rrggbb`. Changes apply and preview immediately, are written after about 400 ms to `~/.dsh/dsh-heipm/theme.json` and shared by all windows. The settings page itself uses host tokens only, so custom colours never make it unreadable. |
| Chinese thinking | Optional `dsh-heipm-thinking`, off by default and without options. When enabled it asks the model to think in Simplified Chinese through a system prompt section, a required runtime context, and a per-turn user reminder when the host supports it. Reply language still follows the user; actual results depend on the model. |
| One-line UI fallback | If a UI feature misbehaves, disable only `workspace-menu` or `process-shelf` as shown under [Compatibility](#compatibility) and refresh back to native host behaviour. |

## Screenshots

Captured from the real running DSH app, cropped to the plugin surface; other workspace and session names are not shown.

**Quest list: nested subtasks, awaiting/done states and read-only acceptance evidence**

![Quest list](docs/assets/overview.png)

**Experience flow: global knowledge cards grouped by category, searchable, with legacy import, draft review and new-card actions**

![Experience flow](docs/assets/procedures.png)

**Workspace context menu: open project root, rename, unregister workspace**

<p align="center"><img src="docs/assets/workspace-menu.png" width="369" alt="Workspace context menu"></p>

## Installation

The current source package is **`1.1.0`** and the latest GitHub prerelease tag is **`1.1.0-rc1`**. Requirements:

- Node.js `^22.19 || >=24`
- DSH `>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`
- Cordis `~4.1.0 || ~4.2.0 || ~4.3.0` (optional peer, provided by the host)

### Install from npm

```bash
dsh plugin --profile desktop add dsh-heipm
```

> [!WARNING]
> The npm registry's `latest` tag may lag behind current source and GitHub prereleases. As of `1.1.0-rc1`, npm's latest is still the older `0.22.0` and does not include the 1.x quest-list, experience-flow or Feedback Center changes. To try this release, install the GitHub tag below or link the local checkout.

### Pin 1.1.0-rc1 from GitHub

```bash
dsh plugin --profile desktop add github:heiqisangx-crypto/dsh-heipm#1.1.0-rc1
```

You can also download the source zip for the tag from [Releases](https://github.com/heiqisangx-crypto/dsh-heipm/releases), extract it and link it locally as described below.

### Local development install

1. Clone anywhere:

   ```bash
   git clone https://github.com/heiqisangx-crypto/dsh-heipm.git D:/dsh-Workspace/dsh-heipm
   ```

2. In your target profile's `package.json` (for example `~/.dsh/profiles/desktop`):

   - add `"dsh-heipm": "link:D:/dsh-Workspace/dsh-heipm"` to `dependencies`;
   - add `"dsh-heipm"` to `dsh.profile.bundles`.

3. Run `pnpm install` in the profile directory, or simply restart DSH and let it install profile dependencies.

After installing or switching versions, **fully quit DSH (including the tray process) and start it again**. Prompt-injecting features such as experience flow, quest-list and Chinese thinking also need a **new session** before existing chats see the change.

## Configuration

Sub-plugin defaults live in `cordis.patch.yml`:

| Sub-plugin id | Default | What it provides |
| --- | --- | --- |
| `dsh-heipm` | on | Project manager panel: constraints, skills, experience-flow and quest-list entries, workspace menu, style settings and refresh logic |
| `dsh-heipm-procedures` | off | Experience flow: global knowledge cards, Feedback Center, prompt injection, skill and `/proc-*` commands |
| `dsh-heipm-quest-list` | on | Quest prompt, `quest-list` skill and `quest_read` / `quest_write` tools. When off, the panel hides its quest section and keeps the database on disk |
| `dsh-heipm-ui-beautify` | off | UI beautification: table styling and the session process shelf |
| `dsh-heipm-thinking` | off | Asks the model to think in Simplified Chinese; no extra options |

Override by id in your profile's `cordis.patch.yml`. For example, to enable the experience flow:

```yaml
- id: dsh-heipm-procedures
  disabled: false
```

- **Fully restart DSH** after enabling, disabling or updating any sub-plugin. Hot reload from a profile edit does not re-register system prompts and has been observed to silently drop injections. Prompt, skill or command changes need a **new session**; existing sessions do not hot-update.
- The old atomic plugin id `dsh-heipm-markdown` was renamed to `dsh-heipm-ui-beautify`. Update the id in your profile when upgrading; the old id is treated as disabled.
- Experience-flow `storage` defaults to `sqlite` and can be overridden by the sub-plugin option or environment variable `HEIPM_PROCEDURES_STORAGE`. Non-SQLite mode falls back to legacy Markdown files. Research-oriented switches such as `injection`, `shadowLogging` and `corrections` are off by default.

## Data and migration

| Data | Location | Notes |
| --- | --- | --- |
| Experience cards and feedback | `~/.dsh/dsh-heipm/procedures.db` | SQLite store shared by the current OS user. Writing feedback also creates a read-only snapshot under `~/.dsh/dsh-heipm/snapshots/` |
| Quest list | `<project root>/.dsh/dsh-heipm/quest.db` | One per project, `node:sqlite`, written in transactions; connections use `journal_mode=DELETE`, `busy_timeout=5000` and `foreign_keys=ON` |
| Style theme | `~/.dsh/dsh-heipm/theme.json` | Shared by all windows; bad JSON or invalid colours fall back to defaults |
| Constraints and skills | Project `AGENTS.md`, skill directories and so on | Managed in place; no duplicate copies |

**Quest schema**: `requirement` stores titles, sequence numbers and ordering; `item` stores tree parents, state, evidence, suspension reason/time and ordering; `meta.revision` increments on every effective write and drives panel conflict checks and foreground refresh. Requirements have no `state` column: completion is derived from leaves. Opening an older database adds missing columns automatically.

**Migrating from the legacy Markdown quest list**: `.dsh/dsh-heipm/任务清单.md` is retired. The runtime neither parses nor writes it back and **never imports it automatically**. Quit DSH, back up the project's `.dsh/dsh-heipm/`, then run from the plugin root:

```bash
node scripts/migrate-quest.mjs "/path/to/project"
```

The script preserves the old file and imports only into an empty `quest.db`. A non-empty database or deeply nested legacy entries abort it: inspect manually instead of deleting the database to retry. Only when the exit code is `0` and the output reports `mismatches=0` should you reopen DSH and verify requirement counts, titles and states. Projects already using SQLite need no migration.

**Experience-flow data**: card records are versioned and old versions are kept. Feedback uses tables including `notes`, `note_events` and `resolved_notes`; older tables are upgraded automatically at boot. Legacy `procedures/` files in a project are never modified and can be imported as private drafts or migrated from the old directory. In the default SQLite mode, the global SQLite store is the only authoritative card store.

## Security

- The local HTTP route `/dsh-heipm/api` accepts same-origin requests only, validates caller identity and uses POST for writes. The asset route `/dsh-heipm/asset` is authenticated the same way.
- Constraint and file reads/writes are restricted to candidate files and whitelisted paths of registered projects. Single-file edits are capped at 512 KB, saves carry a version and conflicts return 409.
- Themes are written only to the global `~/.dsh/dsh-heipm/theme.json`; colours are validated and corner radius is clamped to 0–24 px.
- Acceptance evidence images are served only from inside the project root, only `png / jpg / jpeg / gif / webp`, up to 16 MB each; SVG and path traversal are rejected.
- Rename only changes the display name. Delete workspace only removes the DSH registration and deletes no directories, files or sessions.

## Development

Zero third-party runtime dependencies; tests use Node built-ins only, and SQLite comes from Node's built-in `node:sqlite`.

```bash
npm test                  # full suite: 16 scripts
npm run test:procedures   # experience-flow tests
```

Coverage includes quest storage, migration, state derivation, batch and nested writes, agent tools, host routes, panel rendering, experience cards and Feedback Center, UI beautification, process shelf, style settings, workspace menu and fallback contracts. Publishing to npm runs `npm test` automatically through `prepublishOnly`.

```text
index.js                 Host entry: panel API, sub-plugin switches, refresh and plugin mounting
client.js                Browser entry: project manager panel and shared styles
client.procedures.js     Experience-flow client: cards, editor and Feedback Center
client.quest.js          Quest client: task tree, evidence, tracking and layout
client.settings.js       heipm style settings page
client.workspace.js      Sidebar workspace context menu
client.process.js        Process shelf: icon strip, inline details and animation
procedures/              Experience-flow host sub-plugin: SQLite cards, feedback, prompts, tools, commands
procedures/README.md     Feature and data reference (Chinese)
quest-list/              Quest-list host sub-plugin: skill, prompt and tool definitions
quest-list/README.md     Feature and API reference (Chinese)
quest-store.js           Quest SQLite schema, queries, transactions and state derivation
quest-tools.js           quest_read / quest_write tools
ui-beautify/             UI beautification sub-plugin
thinking/                Chinese thinking sub-plugin
templates/               Card-writing templates and helper tools
scripts/                 Legacy quest-list migration scripts
docs/                    Host contract, storage notes and README screenshots
test/                    Zero-dependency tests
```

> Browser chunks must stay at the package root and be named `client.*.js`; this is a hard DSH `client-modules` requirement. Host sub-plugin entries live in their own folders. The new `procedures/README.md`, `quest-list/README.md` and screenshot assets are included in the published package.

## Compatibility

- DSH `>=0.2.2-rc.1 <0.3.0-0 || >=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0`, Cordis `~4.1.0 || ~4.2.0 || ~4.3.0` and Node `^22.19 || >=24`. If you install Node yourself, it must also satisfy the host's requirements.
- Client UI depends on host services `slots`, `locale` and `workspaces`; style settings use the `settings.section` slot; the workspace menu relies on sidebar workspace rows' `data-row-key`. The process shelf relies on semantic conversation attributes (`data-chat-flow-kind`, `data-chat-group-part`, `data-variant="think"`, `data-tool`, `data-disclosure-row`) rather than CSS Module hashed class names.
- When a host contract is missing the plugin fails closed. All fragile dependencies are centralised in `HOST_CONTRACT` in `client.js` and [docs/HOST_CONTRACT.md](docs/HOST_CONTRACT.md); check that document item by item when upgrading DSH.
- If a UI feature misbehaves, opt out with one line and refresh to restore native host behaviour:

  ```js
  localStorage.setItem('dsh-heipm:ui:disabled:v1', JSON.stringify(['process-shelf']))
  ```

  Available ids: `workspace-menu` and `process-shelf`. They disable only the corresponding UI enhancement, not the sub-plugin.

## Credits

- The original **experience-flow** prompt, knowledge-card format and the practice of looking up cards by task tags before starting came from [DSH-agent-procedures](https://github.com/MiHjy12138/DSH-agent-procedures). dsh-heipm turns it into a global SQLite card store with retrieval and reporting tools plus a Feedback Center, wired to this plugin's data contract.
- The **Chinese thinking** prompt text originates from [dsh-thinking-language](https://github.com/liangzz1998/dsh-thinking-language) (MIT, Copyright (c) liangzz1998). This plugin ships it as the opt-in `thinking/` sub-plugin and adapts it to the current host's three-channel injection.
- Engineering judgement draws on [UB mode](https://github.com/unclebob/ub-mode) by Uncle Bob and [AI Coding 的第一性](https://www.bilibili.com/opus/1261918888325545988). Thanks to the upstream authors and public materials.

## License

[MIT](LICENSE) © 2026 heiqisang and the dsh-heipm contributors.
