# Studio

[简体中文](README-zh.md)

Studio opens local files and directories in a browser or desktop workbench. You can keep using the same Markdown, HTML and JSON files in other tools.

## Quick start

Use Node.js 24 or later and npm.

```sh
npm install -g @yaocoreai/studio
stu .
```

Run `stu` for help. Open a single file with `stu ./report.md` without loading the parent project. Use `stu client start` for the selected desktop client.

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

## Documentation

- [User guide](docs/guide.mx/en.mdx)
- [Plugin behavior](docs/features.mx/en.mdx)
- [Design principles](docs/philosophy.mx/en.mdx)
- [Architecture and owners](docs/architecture.mx/en.md)
- [Overlays across views](docs/plugin-development.mx/en.mdx#overlays-across-views)
- [Build a plugin](docs/plugin-development.mx/en.mdx)
- [Runtime contracts](docs/runtime.mx/en.mdx)
- [Permissions and privacy](docs/security.mx/en.mdx)
- [Command reference](docs/cli.mx/en.mdx)
- [Independent distributions](docs/distribution.mx/en.mdx)
- [Testing](docs/testing.mx/en.md)
