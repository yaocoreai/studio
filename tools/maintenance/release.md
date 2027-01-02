# Official releases

1. Check diffs, remote branches, tags and public npm versions. Choose an unused version, synchronize manifests, lockfile and public kit. Preserve prior release notes.
2. Run required tests, build, pack and inspect contents and hashes. Commit and push the reviewed source and tag. Create a GitHub release with the verified archive. Mark development versions as prereleases.
3. Publish the identical archive with `npm publish ARCHIVE --access public --tag latest`. Use official browser authorization. Never expose credentials. Poll public version metadata, dist-tags and latest integrity. HTTP acceptance alone is insufficient.
4. For delayed visibility inspect npm staging and version lifecycle status. Resolve validation problems, verify pending artifacts before approval, and monitor until downloadable. Never upload duplicates or hide staging failures with a new version. Diagnose prolonged outages and report concrete external blockers.
5. Download from the official registry with a fresh cache and compare with the GitHub asset. Verify the active CLI path and prefix, install `npm install -g @yaocoreai/studio@latest --prefer-online`, then check `studio --version` and the global npm listing.
6. Use the registry-installed CLI to launch an isolated workspace. Test precise tail reads and writes on a file of at least 64 MiB, unchanged surrounding bytes, rereads and stale revision denial. Clean up temporary services and fixtures. Report release URLs, registry version, latest tag, installed version and actual results.
