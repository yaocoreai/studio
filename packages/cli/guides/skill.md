# Writing extension guides

Start with `studio extension create vendor --standalone`. A guide-only extension needs no view, host or compiler. Declare the guide in package.json. List linked Markdown files in resources. Guides follow the extension. Manage AI discovery under Settings → General → Workbench.

```json
{
  "name": "studio-plugin-vendor",
  "version": "1.0.0",
  "studio": {
    "type": "plugin",
    "id": "vendor",
    "apiVersion": 1,
    "skill": "skill/SKILL.md",
    "resources": [
      "skill/theme.md"
    ]
  }
}
```

Keep `skill/SKILL.md` short. Describe when to use the extension and link to `./theme.md` for details. Declare translations such as `skill/SKILL.zh.md` in resources. Never include credentials. Install and enable the built package before testing the two guide queries.

```sh
studio extension build vendor
studio extension verify vendor
studio extension pack vendor
studio extension install ./vendor-1.0.0.tgz --local --dry-run
```

Run from the parent of vendor. The archive is written to the current directory. Review the plan and install in a local terminal before reading the guides. Complete authorization if prompted.

```sh
studio extension install ./vendor-1.0.0.tgz --local --yes
studio extension skill vendor
studio extension skill vendor/theme.md
```

In package.json, declare `skill` for on-demand reading. Add `"proactiveSkill": true` to offer a separate switch in AI skills. The user decides whether to include the summary in project instructions.

Use a single-line description in the YAML front matter of SKILL.md, up to 200 characters without controls, backticks or angle brackets. Guides without an eligible summary remain readable. Layouts with manage access use `connectDiscovery` with action inspect for the catalog and managed block, dismiss for local refusal, preview with id and enabled, then apply with the same fields, token and confirmed set to true. The server rechecks the file version and proposed content. Fetch guide bodies on demand with `skillText`.
