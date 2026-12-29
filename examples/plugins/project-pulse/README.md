# Project Pulse

A standalone read-only Dashboard widget that shows up to five interactive documents. Select a count to send a Layout notification. The example requests project discovery and task summaries. It cannot write files or tasks.

From an empty development directory with Studio installed, create the SDK types and TypeScript configuration, then replace the scaffold sources. Set SAMPLE to the absolute path of this example.

~~~sh
studio extension create project-pulse --project
cp "$SAMPLE"/{index.tsx,package.json,plugin.json} project-pulse/
cd project-pulse
npm install
npm run typecheck
npm run build
studio extension dev . --global --yes
~~~

Use a disposable explorer with a valid document for testing. Open Dashboard. Change a task in the document and verify that the count updates. The first subscription establishes a revision. The host coalesces rapid changes and pushes a marker to the visible widget. Queries reuse unchanged results within the view. Run studio extension deploy . --local --dry-run to review the target and permissions before deployment.
