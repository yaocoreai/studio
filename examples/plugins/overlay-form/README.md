# Nested overlay form

Run from the Studio repository root with the updated build. Use a fresh temporary explorer so the examples stay local. Review both plugins before using `--yes` to trust the builds.


```sh
npm run build
demo=$(mktemp -d)
node packages/cli/index.mjs extension deploy "$PWD"/examples/plugins/overlay-form/bridge --local --yes -w "$demo"
node packages/cli/index.mjs extension deploy "$PWD"/examples/plugins/overlay-form/probe --local --yes -w "$demo"
node packages/cli/index.mjs "$demo"
```

Open **Welcome → bridge → Edit**. Select Design and turn on Request review. Apply requires a name of at least three characters and a review note when enabled. The result lives in the launcher until unmount. Cancel preserves the previous result. Short timeout demonstrates automatic dismissal after 1.8 seconds.


- [Bridge](bridge/index.tsx) contributes a dashboard widget and hosts the nested slot.
- [Probe](probe/index.tsx) contributes both the launcher and a separate workbench overlay. The [manifest](probe/package.json) declares the public setting and file access separately from the private action.


**Settings** saves non-sensitive data to the explorer’s public `probe.profile` setting. **File** creates or updates `probe-profile.json` in the explorer root. Reopen each to compare the saved values. Change the file elsewhere while editing to test conflict handling.

