# Git for Studio

[简体中文](README-zh.md)

Build and development logs default to English. Start with `npm run dev` or `studio .` and open `.git` in Explorer. The bundled extension opens directly in a writable folder. Revoke or restore access in **Settings → Git**.

This bundled native extension opens an ordinary repository's `.git` directory in an Explorer tab. It requires a trusted local repository, system Git and a writable Studio session on macOS or Linux. Native code runs with the OS user's privileges.

Open your folder and click `.git`. Save editor drafts before staging. Stage a saved file or deletion, unstage without changing the working copy, or enter a message to commit **all staged changes**, including those staged elsewhere. Configure your Git identity first.

Use the checkboxes in each group or Shift-click a range. With no selection, Stage all and Unstage all affect the whole group. With a selection, only checked paths are processed. Staging supports saved files without a per-file size cap, including ordinary binary files, and deletions. Large files are checked in chunks. Protection or stale revisions prevent the entire index update.

Staging and unstaging have no fixed deadline. Progress shows the current phase, file counts and bytes checked for large files. Cancel before the index write to preserve the previous staging area. Once the write starts, wait for it to finish.

In History, copy a commit ID or create a branch or lightweight tag at that commit. Branches & tags supports copying names, renaming local branches and confirming deletion of merged non-current local branches or local tags. These actions leave remotes unchanged.

Staging and unstaging require write access to `.git/index`. In Settings → General → File rules, use deletion protection for `.git` to prevent accidental deletion. Read-only protection blocks staging.

History shows commits in topological order. Search by author, subject, ref or hash. Clear the search to restore graph edges. Select a row or use arrow keys to view the message and file statistics. Merges compare against the first parent. Author email is not requested.

Click a history file or the diff icon in Changes to switch between inline and side-by-side comparisons. Working files compare against the index, staged files against HEAD. Local filters apply before comparison. Binary and protected data are unavailable for text comparison. Create a local branch at HEAD without switching the working tree. Stashes are listed by ID and date. Renames appear as deletion and addition.

Click the current branch in the header to open Branches & tags. Switch checks out a local branch or creates a tracking branch from a remote branch. Merge integrates the selected branch into the current branch. Save drafts and commit or stash tracked changes first. A conflict detected during merge preflight leaves the working tree unchanged.

Pull only fast-forwards the current branch. Push sends committed history for that branch only. Without an upstream, Publish to prefers origin or the sole remote and sets tracking. Fetch updates remote branches without changing working files. If history diverges, merge the remote branch from Branches & tags. Configure the remote and noninteractive credentials in Git first. HTTPS, SSH and local repositories are supported.

Pull, Fetch, Push and Publish have no Studio deadline. Cancel during transfer. Progress shows the phase, object counts, data transferred and speed when Git reports them. Once Pull starts updating the working tree, wait for completion. Cancellation cannot undo remote updates or changes to tracking refs. Fetch and check before retrying an interrupted push.

Commit, Switch, Merge and branch or tag management also have no fixed deadline. Progress shows the current phase and file counts when available. Cancel during checks or preparation to keep the commit message or dialog input for retry. Once Git starts updating the index, references or working tree, wait for completion.

Automatic refresh, history, commit details, diffs, branches, tags and stashes have no fixed deadline. Slow queries show the current phase and completed steps. Cancel to keep the last loaded results and pause automatic refresh. Select Refresh or switch views to resume.

Scroll to load more changes, commits, branches and tags, stashes, long messages, commit files and diff lines. Lists and diffs render nearby rows and retain loaded data for scrolling back. History and ref searches include unloaded results. Group checkboxes select loaded files and selections persist while scrolling. Without a selection, Stage all and Unstage all cover the entire group. Diffs filter full snapshots before paging by row count and text length. Very long lines span segments. Large comparisons still require local memory for the snapshots.

Git uses icons and text for progress, success, warnings, failures, cancellation and paused refreshes in both themes. History arrows identify outgoing and incoming commits relative to the current branch’s upstream.

Opening `.git` loads the repository. On macOS and Windows, retained local views use native directory notifications to invalidate cached pages. Hidden views run no Git queries. Returning reuses unchanged list pages unless notifications were unavailable, interrupted or the view was evicted. Visible views refresh after changes and Git operations. Manual refresh remains available. Explorer shows no change markers.

Resolve conflicts and unfinished operations in Git. Custom clean/smudge filters, partial clones, signed commit settings and hooks may prevent inspection or writes. Linked worktrees with a `.git` file, and discard are outside this version.

When refreshing, history and ref pages can be reused when refs and query inputs match. Working diffs and writes still check current data. The active view publishes `git.repository-changed` on observed changes and successful operations.
