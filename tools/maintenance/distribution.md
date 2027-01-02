# Independent distributions

Reserve in-process infrastructure for trusted distributions. Run npm server plugins in explicitly approved workers. Verify signatures, server ownership, runtime digests and verifier identity. Use the shared registry, published view grants and `@studio/sdk/server`. Keep business code and compilers out of Core. Build trusted source only. Each extension owns its package and lockfile. Install dependencies per platform with `npm ci`. Reject missing required dependencies and links.

Run `npm run test:distribution -- /absolute/path/core.tgz --browser` with the isolated public kit and dependencies. Verify no bundled defaults or business index, then check the signed product after removing extension source, including Three.js, actual file operations, filtering, tasks and read-only refusals.

For offline runs follow the [cache preparation steps](../../docs/testing.mx/en.md#offline-distribution-verification). Use a trusted mirror and a dedicated cache per platform. Run `npm run cache:distribution:check -- /absolute/path/core.tgz` to diagnose missing dependencies, then `npm run test:distribution -- /absolute/path/core.tgz --offline --browser` for the full check. A successful cache check alone does not verify a signed product.
