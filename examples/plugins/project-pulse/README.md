# Project Pulse

A standalone read-only Dashboard widget that shows up to five interactive documents. Select a count to send a Layout notification. The example requests project discovery and task summaries. It cannot write files or tasks.

From an empty development directory with Studio installed, create the SDK types and TypeScript configuration, then replace the scaffold sources. Set SAMPLE to the absolute path of this example.

~~~sh
studio extension create project-pulse --project
cp "$SAMPLE/index.tsx" "$SAMPLE/package.json" project-pulse/
cd project-pulse
npm install
npm run typecheck
npm run build
cd ..
studio extension dev ./project-pulse --local --dry-run
~~~

Use a disposable folder containing an CX project for testing. Review the plan, then run `studio extension dev ./project-pulse --local --yes` in a local terminal. Open Dashboard. Change a task in the document and verify that the count updates. The first subscription establishes a revision. The host coalesces rapid changes and pushes a marker to the visible widget. Queries reuse unchanged results within the view. Run studio extension deploy ./project-pulse --local --dry-run to review the target and permissions before deployment.
