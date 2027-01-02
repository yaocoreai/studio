# Native clients

- Treat the SDK in packages/sdk/client.mjs as the public client boundary. Keep the folder picker, startup policy, window implementation and application preferences within the client. User clients run out of process. Only trusted distribution code can provide integration hooks.
- Preserve the CLI and browser path when no desktop client is installed. The personal client selection and signed distribution default have different scopes. Never persist one-use navigation tickets.
- For signed client changes also run `npm run test:mac:orbit` on macOS. Verify the independent application with no official client, including restart after removing the build kit.

- Run `npm run test:startup` separately for launcher, installation or signing changes. Use one isolated round unless diagnosing a repeat-run problem.
- macOS App and `studio launcher start` restore the last writable folder when appropriate. Explicit targets win. Preserve terminal ownership, signed-product isolation, port and read-only boundaries. Use one-time handoff credentials without privacy grants. No daemon. Check concurrent launches, bidirectional switching, recent folders, idle exit and stale paths.
- Native desktop changes require `npm run test:mac` with Xcode tools, Chrome, Accessibility and fresh signing fixtures. Use LaunchServices and real windows. Never change default associations. Only run `npm run test:finder` with explicit foreground permission. Target only matching temporary windows. Stop and clean up on failure. Test default associations in a disposable account or VM.
