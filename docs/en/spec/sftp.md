# SFTP file transfers

> [简体中文](../../spec/sftp.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [SSH](./connections.md) · [Workspaces](./workspace.md) · [Transfer impact](./change-impact.md#link-07)

[Browsing](#sftp-01) · [Transfers and conflicts](#sftp-02) · [Download commit](#sftp-03)

## SFTP-01

**Entry and lifetime.** On desktop, reuse the authenticated connection when opened from a live SSH session. Open a separate connection from a saved profile. The file sidebar defaults to the right and can move left. It retains its browsing session. Collapsing or hiding it leaves transfers running. Close the old browsing session on target change or unmount. Ignore stale directory results.

Opening the [file sidebar](../../../src/store/sftp-panel.ts) restores normal view. While transferring, opening it from another host expands the existing panel and preserves the current target and direction. Resolve relative paths from the remote home directory and show the server-resolved path. Use the browsed directory for transfers. Browsing alone must not write remotely.

Bind the panel to the [SSH-04](./connections.md#ssh-04) route at open time. Use the live SSH route when reusing a session. Verify it on standalone connections, fallback and recovery. Stop recovery and prompt to reopen on a changed or invalid route. Never transfer previous paths, selections or queued files to a new target. Enable transfers on a new or reopened session only after a successful directory read. Close that session on failure. Configuration edits do not interrupt active transfers.

## SFTP-02

**Transfers and conflicts.** Show overall and per-file progress. Scope progress, conflict decisions and cancellation by transfer ID. Decide collisions per file and continue after skipping. Stop the transfer after 10 minutes without a decision.

| Direction | Choices | Write and interruption behavior |
| --- | --- | --- |
| Upload | Overwrite, skip | Create remote directories as needed. Cancellation leaves written content and may leave a partial file |
| Download | Overwrite, skip, stop download | Preserve empty directories during recursion. Write to a temporary file in the target directory and replace only after completion and recheck. Cancellation or failure preserves the original file |

## SFTP-03

**Committing downloads.** Stop if a confirmed target is modified, replaced or deleted. A path originally absent must not overwrite a newly appeared file. Replace a symbolic link itself, keeping the file it points to. Preserve ordinary file read, write and execute permissions on Linux and macOS.

**Acceptance example**　Skip the first collision in a batch download. Another program modifies the second file after overwrite confirmation. Stop the download and preserve the newer local contents, keeping other completed files.

**Implementation**　[`SftpSidebar.tsx`](../../../src/components/layout/SftpSidebar.tsx) · [`sftp-transfer.ts`](../../../src/store/sftp-transfer.ts) · [`sftp.rs`](../../../src-tauri/src/protocol/sftp.rs) · [`transfer.rs`](../../../src-tauri/src/protocol/sftp/transfer.rs) · [`upload.rs`](../../../src-tauri/src/protocol/sftp/upload.rs) · [`download.rs`](../../../src-tauri/src/protocol/sftp/download.rs)
