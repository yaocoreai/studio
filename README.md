# Studio

[简体中文](README-zh.md)

**Describe a tool in Codex. Use it every day in Studio.**

Studio is a local workbench and knowledge base for people and AI agents. Write notes, organize project files, and ask your agent to build a view that fits the way you work.

Turn a folder of daily order exports into a sales dashboard. Check margins beside your conversation today. Drop in tomorrow’s file and open the same tab again.

| Welcome | Explorer | Settings |
| :---: | :---: | :---: |
| [![Welcome](docs/screenshots/home-en.png)](docs/screenshots/home-en.png) | [![Explorer](docs/screenshots/notes-en.png)](docs/screenshots/notes-en.png) | [![Settings](docs/screenshots/settings-en.png)](docs/screenshots/settings-en.png) |
| **Unlock vault** | **Codex · Weekly brief** | **WorkBuddy · Dashboard** |
| [![Unlock vault](docs/screenshots/lock-en.png)](docs/screenshots/lock-en.png) | [![Codex · Weekly brief](docs/screenshots/codex-en.png)](docs/screenshots/codex-en.png) | [![WorkBuddy · Dashboard](docs/screenshots/workbuddy-en.png)](docs/screenshots/workbuddy-en.png) |

*The Codex and WorkBuddy conversations are simulated with fictional data. Click any screenshot to enlarge it.*

## Open your first folder

**[Download Studio 1.0.1](https://github.com/yaocoreai/studio/releases/tag/1.0.1)** and choose an existing folder. The installer includes Node.js. You can start reading without importing your notes.

[macOS Apple Silicon](https://github.com/yaocoreai/studio/releases/download/1.0.1/Studio-1.0.1-darwin-arm64.dmg) · [Windows x64](https://github.com/yaocoreai/studio/releases/download/1.0.1/Studio-1.0.1-win32-x64.exe) · [Debian / Ubuntu x64](https://github.com/yaocoreai/studio/releases/download/1.0.1/Studio-1.0.1-linux-x64.deb)

### Try it in Codex

Install the CLI with **Node.js 24 or later and npm**. Start Studio in the folder your agent will work in.

```sh
npm install -g https://github.com/yaocoreai/studio/releases/download/1.0.1/yaocoreai-studio-1.0.1.tgz
studio .
```

Studio prints a local URL. Run `studio . --open` to also launch your default browser.

Open the printed local URL in the Codex desktop browser pane. On first use, preview the workbench guide and optionally add it to `AGENTS.md` so your agent can find the development instructions. You can also use a local command runner such as Claude Code or WorkBuddy. Browser support varies by client.

## One request, a dashboard you can keep

Copy the [fictional sales example](examples/sales) into a fresh folder. Open that folder in Codex and Studio and try this prompt.

> Build a read-only Studio dashboard in this project, in a tab to the right of Explorer. Read JSON orders from orders/. Sales and cost are in cents. Show daily sales, gross profit and order count. Let me filter by date, flag duplicates and invalid rows, and update when files change. Deploy it, check the numbers in the browser with sample data and fix any issues.

**Want your agent to handle the next change too?** Enable **Trust local plugin builds** when previewing the workbench guide. Confirm once for this folder. Ordinary tab and report updates can reuse that approval across restarts. Build dependencies run as your OS user, so choose trusted folders only. Vault access and elevated privileges still require separate review. [Setup and revocation](docs/guide.mx/en.mdx)

Your agent can look up the SDK, build the plugin and run checks. A simple daily brief can use the new `--tab` template without installing dependencies. This sales example uses React and requests read permission with list, read and watch services. Visual checks require browser access.

**Open Sales and check the two excluded rows.** The third repeats an order ID and the fourth has an invalid amount. The three valid orders total $212 in sales and $121 in gross profit. Select April 2 to see $38 in gross profit.

Select All dates and copy `c.json` into `orders/`. Without a refresh, sales rise to **$337** and gross profit to **$191**. See the running example below.

[Browser screenshot](docs/screenshots/sales.png) · [Run the example](examples/sales/README.md) · [Plugin source](examples/plugins/sales-desk) · [Browser checks](tests/independent/sales.mjs)

Next week, ask your agent to deduct shipping costs and highlight days with a loss. The source stays in the project so your agent can refine the same tool.

## What else could you build here?

**Turn notes into a weekly review.** Record meetings in Markdown and track tasks on a canvas. On Friday, ask your agent to summarize completed work, risks and open questions from selected notes. Open the draft alongside its sources to check each claim before sharing. [User guide](docs/guide.mx/en.mdx)

**Turn a media folder into a review desk.** Browse scripts, images and videos in Explorer. Ask your agent to build a shot-by-shot view of narration, footage and review notes. Connect and authorize separate tools for transcoding or rendering. [Plugin capabilities](docs/features.mx/en.mdx)

**Give each collection its own interface.** Put a metric on the welcome page, a report in its own tab or a custom viewer on folders with a particular suffix. Your agent can build those views with Studio’s public components and plugin API. [Plugin guide](docs/plugin-development.mx/en.mdx)

## Choose what you share with AI

Before analyzing customer feedback, use local dictionaries and patterns to find contact details. Optionally confirm a review of the remaining text by local Ollama or a trusted compatible model. Check the matches and encrypt selected fields in the vault. You can reveal originals temporarily while ordinary Studio reads still return redacted content.

**Prepare files before granting access.** Creating a vault leaves existing plaintext intact. External agents with file or screen access may still see originals. Keep those outside the agent’s reach and share only reviewed copies. [Privacy and model settings](plugins/privacy/docs/behavior.mx/en.mdx)

<details>
<summary>For developers · Architecture, plugins, trust and AI discovery</summary>

## How Studio works

Files and folders are resources. A plugin adds meaning, views and actions. The core mounts one layout through `shell.root`. A missing optional viewer leaves ordinary browsing available where access rules allow.

Start with existing tools. Extend the resource owner for its business rules. Use public contracts to connect independent providers. Bundled and independent plugins share the public SDK. [Embedded apps](docs/plugin-development.mx/en.mdx#automatic-embed-runtime) can run standalone and delegate selected UI operations when hosted.

## Personal and project plugins

Declare project packages or relative folders in `package.json` under `studio.plugins`. Personal plugins use `~/.studio/package.json`. Review the source and dependencies before installing.

```sh
stu plugin search markdown
stu i PACKAGE
studio extension list --sources --json
```

Replace `PACKAGE` with the reviewed npm package. To create a plugin in a development directory, run `studio extension create hello-card --ui`.

## Trust and privacy

Server Workers run as your OS user. Review the build before granting execution. Unlocking protected data in a human view does not grant AI or third-party plugins access. Required filters and authorization checks must remain active.

## AI discovery

Use `studio extension skill studio` to read the workbench guide. Discovery is optional. The managed block below locates guides and grants no permissions.

```markdown
<!-- studio:begin -->
Use local paths for files. For studio:// resources or managed projects, run `studio extension resolve <target> --json`.
For project tools, editors and plugin development, read `studio extension skill studio/development.md`. Use project scope unless global scope is requested.
Read `studio extension skill studio` for workbench commands. Discover capabilities with `studio extension list --skills --json`. Read only the relevant guide with `studio extension skill <id>` or `studio extension skill <id>/<guide>.md`.
<!-- studio:end -->
```

## Development

```sh
npm ci
npm run dev
npm test
npm run test:plugin -- git
```

Use `npm run dev:desktop` for a watched desktop window. After building, use `npm run start:desktop -- -w .` to open the current folder without a watcher.

From a source checkout, run the commands above in the repository root. Stop the development process with Ctrl+C before running checks.

</details>

## Documentation

- [Release history](VERSIONS.md)
- [User guide](docs/guide.mx/en.mdx)
- [Plugin behavior](docs/features.mx/en.mdx)
- [Design principles](docs/philosophy.mx/en.mdx)
- [Architecture and owners](docs/architecture.mx/en.md)
- [Overlays across views](docs/plugin-development.mx/en.mdx#overlays-across-views)
- [Build a plugin](docs/plugin-development.mx/en.mdx)
- [Developing custom file and directory formats](docs/custom-formats.mx/en.mdx)
- [Runtime contracts](docs/runtime.mx/en.mdx)
- [Permissions and privacy](docs/security.mx/en.mdx)
- [Command reference](docs/cli.mx/en.mdx)
- [Independent distributions](docs/distribution.mx/en.mdx)
- [Testing](docs/testing.mx/en.md)

## Looking ahead

We want to make it easier to rediscover tools in a project, compare an agent’s changes visually and restore earlier versions. We’re also exploring run history and retries for recurring work such as daily reports and media processing.
