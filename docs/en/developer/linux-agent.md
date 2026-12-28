# Linux Agent

> [简体中文](../../developer/linux-agent.md) · **English** · [SSH-05](../spec/connections.md#ssh-05) · [Collaboration design](./ssh-session-collaboration.md#agent)

Run `lazyterm-agent` in an interactive terminal on the Linux host to give a new shell and its foreground jobs a dedicated pseudo-terminal (PTY). After SSH disconnects, reattach on the same host in the same network namespace under the same OS account. Existing ordinary SSH jobs cannot move into the Agent. The desktop and Android [background mode menu](../user/features.md#ssh-background-mode-and-background-sessions) can invoke it explicitly. Deployment requires explicit confirmation.

## Install from the client

1. In a connected SSH tab, open background mode. LazyTerm Agent is selected by default. Choose **Install bundled Agent…**. Read-only inspection detects the Linux architecture, account, path and existing file digest.
2. Review the host, account, destination and bundled SHA-256. Only **Confirm installation** or **Confirm replacement** uploads the binary over the existing SSH connection. No gateway, internet access or sudo is required. Cancellation makes no changes. App updates leave the remote file alone.
3. The client rechecks the target and stages a temporary file in `$HOME/.local/bin`. It verifies SHA-256 and `--client list` before installing `lazyterm-agent` for the current user. Running processes keep the previous version. After the list refreshes, choose a session to create or resume. After a timeout or disconnect, inspect the file digest and list again.

The host needs SSH exec, POSIX `sh`, `sha256sum`, `mktemp`, `ln` and `mv` with `-T` support, and common system utilities. The account needs execution permission in its home directory and read access to `/proc/net/unix`. Symlinks at `.local`, `bin` and the destination are rejected. Selection uses `uname -m`. For 32-bit ARM the client also checks `/proc/cpuinfo` for hardware floating-point support. An administrator can preinstall the binary on restricted hosts.

The client checks `$HOME/.local/bin/lazyterm-agent` first, then the remote noninteractive shell's `PATH`. Selecting Agent or fetching background sessions from the tree runs `--client list` on a separate authenticated SSH channel. The first protocol line must be `LAZYTERM_AGENT_V1`. Replace CLI-only builds before connecting. The client reconnects with a PTY and runs `--client new [name]` or `--client attach <id>`. It verifies the returned ID before enabling input. Managed exit status 42 indicates detach and 0 indicates shell exit. The ordinary CLI retains its own exit semantics.

## Versions and compatibility

Run `lazyterm-agent --version` on the host to identify the executable on your shell path. The client prefers the user-local copy. Check that copy with `"$HOME/.local/bin/lazyterm-agent" --version`. Running hosts continue using their original code.

Starting with 0.1.0, `--client list` adds `VERSION x.y.z` after the protocol marker, including on empty lists. Older clients ignore the line. Missing metadata displays an unknown version and preserves compatible V1 operations. The client reuses the list request, compares three numeric components and suggests an update only when the bundled version is newer. Installation verifies the staged digest, protocol marker and expected version.

## Standalone packages

Run [Package Linux Agent](../../../.github/workflows/linux-agent.yml) manually. Extract the artifact ZIP and select the archive matching the **remote host**. Each includes the executable, corresponding Agent sources, dependency lockfile, target, binary digest and license files. SHA-256 checksums accompany the archives. The workflow publishes no release.

| Host userspace | Artifact suffix | Rust target |
| --- | --- | --- |
| 64-bit ARM Linux | `arm64` | `aarch64-unknown-linux-musl` |
| ARMv7 Linux, 32-bit hard float | `armv7hf` | `armv7-unknown-linux-musleabihf` |
| x86-64 Linux | `x86_64` | `x86_64-unknown-linux-musl` |

On Linux, use a fresh directory and verify the artifact source first. The example installs ARM64. Replace `arm64` with `armv7hf` for ARMv7 or `x86_64` for x86-64. Installation replaces any existing executable at this path. Existing hosts retain the old code until their tasks exit.

```sh
sha256sum -c lazyterm-agent-linux-arm64.tar.gz.sha256
tar -xzf lazyterm-agent-linux-arm64.tar.gz
install -Dm755 lazyterm-agent "$HOME/.local/bin/lazyterm-agent"
"$HOME/.local/bin/lazyterm-agent" --client list
```

Using PowerShell 7.3+ on Windows and Rust via rustup, run from the repository root to package all three targets and refresh embedded files.

```powershell
rustup target add aarch64-unknown-linux-musl armv7-unknown-linux-musleabihf x86_64-unknown-linux-musl
.\scripts\package-linux-agent.ps1
```

Archives and checksums are in `agent/target/packages/`. The script cross-links with `rust-lld`. Keep [embedded executables and checksums](../../../src-tauri/native/linux-agent/) together with Agent source changes. Desktop and Android use `include_bytes!` and require all three files to compile.


## Naming and resuming

Run `lazyterm-agent new codex-api` to name a background session, or omit the name. `list` shows IDs and optional names. Always use the original ID for `attach <id>`. Names are case-sensitive and unique per account and network namespace. Use 1–128 ASCII letters, digits, hyphens or underscores. Detach preserves the name until the host exits. Avoid sensitive information because names can appear in `/proc/net/unix`.

The V1 client protocol retains the ID line and may add `NAME <id> <name>` and `INFO <id> <created> <last_activity> <attached>`. Times are Unix seconds. PTY input and output both count as activity. Missing fields from older hosts are unknown.

- `lazyterm-agent new-detached [name]` starts an 80-column, 24-row background shell without an interactive terminal and returns `LAZYTERM_CREATED <id>`. The tree uses this command. In-tab creation uses `new`.
- `lazyterm-agent attach <id> --takeover` allows detaching a previous client. LazyTerm retains the existing tmux takeover preference, off by default. The original client receives a detach status and jobs continue. Pins reattach only to the original ID on the same SSH target and route.
- `lazyterm-agent rename <id> <name>` names or renames a running session and returns `LAZYTERM_RENAMED <id> <name>`. The host checks the UID and name, then reserves the new name before releasing the old one. Conflicts preserve the name, PTY and attachment. Older hosts lack this operation. Replacing the executable only affects new sessions.
- `lazyterm-agent kill <id>` immediately stops the PTY foreground process group and shell, returning `LAZYTERM_ENDED <id>` on success. LazyTerm asks for confirmation first. Processes that left the terminal may survive.
- New hosts track a screen of up to 200 rows by 512 columns and 500 scrollback lines in memory. Reattachment restores text history and screen state and sends `SIGWINCH` to the foreground process group. No history file or raw control sequence replay. Replacing the executable leaves older hosts unchanged.

## Install from source and use the CLI

Run the following from the LazyTerm repository root on an approved Linux host. Use Rust 1.85 or later, Cargo, a system linker and libc development files. The per-user installation needs no root privileges. Administrators can also compile in a compatible environment and distribute the executable.

```sh
cargo install --locked --path ./agent --root "$HOME/.local"
"$HOME/.local/bin/lazyterm-agent" new
```

1. Note the 16-digit hexadecimal session ID. In the new shell, change directories and start Codex or another interactive program. The shell inherits the launch directory and environment and uses `$SHELL -i` with `/bin/sh -i` as fallback.
2. Press **Ctrl+]** to return to the outer terminal and leave the remote task running. You can also reconnect after unexpected SSH loss.
3. Run these commands in an interactive SSH terminal under the same account, replacing the example ID. `list` discovers candidate IDs through `/proc/net/unix`. Use a known ID directly when access to that file is restricted.

```sh
"$HOME/.local/bin/lazyterm-agent" list
"$HOME/.local/bin/lazyterm-agent" attach 0123456789abcdef
```

4. To finish, exit the foreground program normally and run `exit` in the hosted shell. After all sessions finish, optionally run `cargo uninstall --root "$HOME/.local" lazyterm-agent`. Removing the executable leaves running instances alive.

## Limits

| Symptom | Cause and action |
| --- | --- |
| `session is already attached` | One terminal at a time. Detach the original first or explicitly allow takeover. After a network failure, the server may need time to close the previous connection |
| `session control unavailable` | When termination or rename fails, the client checks the ID over the same SSH connection without modifying the session. Missing `INFO` may reflect an older host or temporary status failure. To end a legacy session, return to it or resume by ID, save work, quit foreground programs and run `exit` in the hosted shell. Replacing the file leaves the original host running |
| `session not found or already ended` | Check host, namespace, account and ID. Shell exit, host reboot or OS logout cleanup can end a session. The Agent never recreates it under the same name |
| A terminal is required or `ENOTTY` | Run in a foreground SSH terminal with a PTY. Use `ssh -t` to request one for remote commands |
| Reattachment lacks the previous screen | Older hosts lack screen recovery. New ones depend on dimensions and application redraw support. Use Ctrl+L in a regular shell |

**The Linux account is the trust boundary.** Other processes under that account can discover, attach to, take over and end sessions. Treat IDs as public. Avoid personal credentials on shared accounts. Temporary SSH forwards and authentication agents can disappear on disconnect. Host policy must allow processes to survive logout. Cross-account handoff, outbound gateway access, recording and restoration across host reboots are outside this version.

## Repository and implementation

Maintain and review [agent/](../../../agent/) in LazyTerm. Its Cargo manifest and lockfile isolate Linux dependencies from Tauri, WebView and desktop dependencies. There is no separate project release process. Prototype and iOS exclude the executable.

- The [frontend](../../../agent/src/linux/client.rs) manages raw mode, window sizing, detach and signals. The [host](../../../agent/src/linux/host.rs) runs separately from the original SSH terminal, owns the PTY master and monitors shell exit.
- The [local protocol](../../../agent/src/linux/mod.rs) uses Linux abstract Unix sockets, `SOCK_SEQPACKET` and mutual `SO_PEERCRED` user checks. Socket names identify endpoints. No network ports or gateway are involved. Management uses a separate same-user socket. Live I/O queues one frame per direction. Restoration queues a bounded screen snapshot in frames. The kernel releases the socket name at session end.
- With Rust and the `x86_64-unknown-linux-gnu` target installed, run this compile check from the repository root in Windows PowerShell. It does not execute the Linux program.

```powershell
cargo check --manifest-path .\agent\Cargo.toml --locked --target x86_64-unknown-linux-gnu
```
