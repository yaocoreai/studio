# Sitenera for Studio

[Studio architecture](../../../../docs/architecture.mx/en.md)

[Simplified Chinese](zh-CN.md)

Roadmap. The [bundled plugin](../../README.md) implements online CMS access through Studio resources. The plugin guide covers project preview, SSG builds, ZIP export and single-domain Pages publishing. Multi-domain targets remain proposals. The baseline is the current WebUnit SDK and Theme Runtime. Editors, developers and publishers share one project per Service origin and site ID.

## Ownership and configuration

Service owns site content, SEO, translations, template settings and visitor records. Developers own the theme working copy. Static HTML is disposable. A site may support SSR and SSG together with one default document source per production host.

```text
North.sitenera/
  project.json
  delivery.json
  themes/linen/
    manifest.ts
    settings.json
```

Online editing needs only the SDK v2 project.json.

```json
{"version":2,"mode":"service","url":"https://cms.example.com","siteId":"north"}
```

The optional delivery.json below is a proposed plugin file. Read it separately from SDK settings.

```json
{
  "version": 1,
  "theme": {"directory":"linen","serviceThemeId":"theme-17"},
  "targets": [
    {"host":"www.example.com","renderer":"ssg","provider":"cloudflare-pages","accountId":"example","project":"north","mode":"direct","previewBranch":"review","productionBranch":"main","api":"same-origin"},
    {"host":"live.example.com","renderer":"ssr","origin":"https://live.example.com"}
  ]
}
```

Validate theme names and match targets to the site domain inventory. Account for every excluded host. Selecting a target must never edit DNS. Keep credentials, tickets, visitor messages, caches and temporary snapshots outside the project. Offline projects continue using static mode and buildProject. Never convert the connected project to static to publish it.

## Studio experience

Ship an independent extension. Register project.types for .sitenera directories containing project.json, use package presentation and sort with files. Open through resource.views. Declare tree, treeFolders and treeLeaves for project navigation and provide the list operation. Keep Core and the default preset unchanged.

Explorer presents overview, pages and content, media, themes, operations, releases and settings. Encode stable IDs per segment in project-bound studio://sitenera addresses. Reuse the project tab for remote nodes. Open real source files in Files using studio://file. Expanding the tree never builds code, loads visitor records or requests all grants.

Show the origin, site ID, current CMS version, local edits and live release. Connect via Privacy after reviewing the target. Allow local browsing when offline. Filter content by module, language and state. Edit fields, sections and SEO alongside a preview. On narrow screens switch between the editor and preview. Use @studio/ui, Zinc, standard dialogs, focus handling and keyboard navigation. Resolve unsaved work and stop requests, listeners, processes and grants on replacement or exit.

Separate operations grants for forms, chat and analytics from editorial access. Distinguish site conversions from edge traffic. Never put visitor data in tree nodes, search indexes, logs or AI context.

## Editing and preview

Use public @sitenera/sdk/project and @sitenera/sdk/service contracts. Combine editable flags with actual grants and runtime support. Check the site on every response. On conflict compare the original, edited and latest versions. Check the outcome of an interrupted write before retrying.

| Action | Precondition | Effect |
| --- | --- | --- |
| Save to CMS | Site, entry, language and revision | May affect SSR immediately. SSG needs a rebuild |
| Save source | File service revision | Local working copy only |
| Sync to draft | Source revision, originalHash and reviewed diff | Upload files individually and build the draft. Block publication on partial failure |
| Switch online theme | Explicit origin and theme confirmation | Calls theme.publish. Pages stays unchanged |
| Deploy static release | Verified artifact and expected deployment ID | Replaces the selected public output |

Offer a download where supported, an existing local theme and a source comparison. Bind execution approval to reviewed code. Track the Service theme ID separately from local directory and content digest. Validate modules, templates, fields, sections and locales against the published snapshot before release.

1. Online preview uses a temporary workspace.preview URL when an SSR preview endpoint exists. Keep tickets in trusted memory only.
2. Local development uses frozen public content with reviewed source. Start with buildCmsSnapshot and loopback preview. Add a snapshot watcher to the runtime for faster refresh. previewTheme expects a local project. Keep refreshing data separate from saving source.
3. Release preview displays the exact candidate. Exclude unsaved edits, draft tickets and production analytics. Use a separate test site for interactive submissions.

## Static release

```mermaid
flowchart LR
  C[Published CMS] --> S[Read-only snapshot]
  T[Reviewed theme] --> B[Local Astro build]
  S --> B
  B --> V[Per-host verification and preview]
  V --> P[Cloudflare Pages]
  U[Visitor] -->|Documents and assets| P
  U -->|Same-origin business requests| W[API routing]
  W --> A[Sitenera Service]
  A --> D[(Data and operations)]
```

1. Check the active site, published theme, homepage, domain inventory, permissions and saved inputs. Freeze the account, project, deployment mode, branch and expected deployment ID. Serialize writes per target.
2. Call ServiceClient.readStaticSnapshot(). Record the opaque version, independent hosts and aliases. Two reads check consistency without locking the CMS. Reject foreign pages, preview tickets and missing homepages.
3. Export filtered source through Studio. A trusted native process stages cms.json and themes/<name> in a temporary directory and runs buildCmsSnapshot(directory, name) without deployment credentials. Bind the snapshot version, source digest, runtime and configuration to a verified output manifest. Preserve the last good build on failure.
4. Exclude _sites and sitenera-domains.json from the public primary root. Use dist/_sites/<host> separately per additional domain. Validate localized documents, assets, sitemap, robots and redirects per host. Verify remote media URLs. Apply alias rules separately.
5. Start with a local review. Confirm any external preview upload. Show affected hosts, page changes, versions, API routing and branch. Before deployment, recheck the snapshot, theme, descriptor, artifact and remote deployment. Stop on drift.
6. Start with one Direct Upload target. Publish the reviewed files unchanged. A later Git option should deploy the artifact commit without fetching new content. Poll the deployment ID and reconcile unknown outcomes before retrying. Track partial results per host.
7. Verify the public host, release marker, representative pages and API content types. Use authorized test records for submissions and analytics. Flag subsequent CMS drift. Roll back only verified artifacts for the same site and target. Leave CMS, assets and visitor data intact.

Route documents and assets to Pages. Route same-origin /_/* requests to a separate Service Worker or gateway. Allow only required visitor paths on public hosts. Keep management traffic separate. Preserve the method, query, body, required session and validated host identity. Reject unknown hosts and exclude APIs from HTML fallback and static caching. Validate /_/public/survey/submit with its challenge and session dependencies and /_/public/analytics/collect with consent settings. During outages keep pages available and preserve unconfirmed form input.

## Implementation and verification

1. Connect and edit. Test wrong sites, revoked access, read-only mode, stale saves, reconnection and concurrent windows.
2. Develop a local theme. Test source approval invalidation, temporary cleanup and production isolation.
3. Connect CMS snapshots to Astro. Test multiple languages, domains, oversized responses and input drift. Scan output for tickets.
4. Ship one host. Test preview, branch mismatch, ambiguous outcomes, verification and rollback.
5. Add domains and operations. Test aliases, partial failures, narrow grants and visitor isolation.

The service workspace advertises build as false. Pages is wired through local connections. WebUnit should expose a public artifact publisher reusing its internal target validation and deployment polling. Never import private package modules. Authorize worker execution, Service access and Cloudflare writes independently. Keep online editing available without native compilation where an authorized transport exists.

Studio's Bearer JSON transport limits responses to 512 KiB and requests to 15 seconds. The SDK requires an Agent Key. Add a trusted transport adapter that authenticates at the credential holder. For large sites add a version-bound paginated or chunked snapshot API with site checks, ordered parts and final digest verification. Restart expired snapshots. Binary theme downloads and authenticated deployments also need dedicated adapters.

See the [runtime contracts](../../../../docs/runtime.mx/en.mdx), [Bearer transport](../../../privacy/server/bearer.mjs) and [hosted tree](../../../explorer/src/hosted-tree.tsx). WebUnit references include apps/sitenera/sdk/configuration.mjs, workspace-service.mjs, service.mjs, pages.mjs, packages/theme-runtime/index.mjs and docs/theme-static.ai/index.mdx. The recovery copy is historical context only. These acceptance cases are planned.
