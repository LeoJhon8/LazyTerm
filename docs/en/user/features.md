# Features

> [简体中文](../../user/features.md) | **English**

## Platform Scope

The desktop application provides the complete multi-protocol workspace described below. The Android ARM64 application supports Android 7.0 or later and currently focuses on SSH: profile management, multiple terminal tabs, command history, quick commands, themes, a mobile key bar, background continuity, automatic reconnect, and in-app updates. Android does not include local shells, Telnet, serial, RDP, VNC, SFTP, desktop split panes/workspace templates, the AI assistant, or Git configuration sync.

## Multi-Protocol Connections

LazyTerm places text terminals and graphical remote desktops in the same tabbed, split-pane workspace:

| Type | Main capabilities |
| --- | --- |
| Local terminal | Creates a PTY through a local shell, with working directory, shell, elevation, and startup-command options |
| SSH | Password, private-key, and interactive authentication paths with credential-vault references |
| Telnet | Connects to compatible Telnet devices and services |
| Serial | Configurable port, baud rate, data bits, parity, stop bits, and flow control |
| RDP | Embedded FreeRDP canvas; optional native MsTscAx host on Windows |
| VNC | Frames, keyboard/mouse input, key sequences, remote cursor, clipboard, and remote resizing |

SSH, Telnet, serial, RDP, and VNC use backoff reconnects for recoverable failures. Authentication rejection, certificate/host-key issues, and invalid configuration normally require user action and are not retried indefinitely.

If an ordinary local shell keeps exiting shortly after startup, LazyTerm retries up to three times and then offers a manual restart. Interactive startup sessions keep their output and wait for a manual restart.

On desktop, New Connection and Quick Connect share the same connection type order. Click to select a type or drag anywhere on its row to reorder it. The arrow changes to a closed hand when dragging starts. Release at the insertion line or outlined grid cell. Your current form and its contents stay in place.

### SSH Proxies

1. Open **Settings → Proxies → New proxy** or select **New proxy** on an SSH form. Saved proxies are reusable.
2. For **SOCKS5** or **HTTP CONNECT**, enter the proxy host and port. The default ports are 1080 and 8080 respectively. For authentication, add a shared username and password in Credentials and select it here. SOCKS5 usernames and passwords each require 1–255 UTF-8 bytes. HTTP Basic usernames cannot contain a colon. Both methods send proxy credentials without encryption. Use them only on trusted networks.
3. For an **SSH jump host**, select a saved direct SSH connection that permits TCP forwarding to the target. Only one hop is supported. If prompted, sign in to each host shown in the dialog.
4. When creating, editing or quickly connecting, enter the final target host and port and select the SSH proxy. The proxy resolves target names. Direct access is the default.

Reconnects, background sessions and desktop SFTP use the same selection. Edits take effect on the next connection. Renaming alone preserves reuse. After changing the proxy endpoint, protocol or login user, refresh the background session list. If the old SFTP session disconnects, reopen the file manager from the intended connection and check the directory before transferring files. Deletion keeps credentials and references. Select a replacement or explicitly choose Direct. LazyTerm never falls back to direct access on proxy failure. SSH selections are independent of the app proxy.

### App Proxy

Open **Settings → Proxies → App proxy**. The default is **Follow system**. Desktop clients use their networking library defaults. Android consults the system proxy selector for each destination, including redirects and exclusions. Choose **Direct** or a saved SOCKS5 or HTTP CONNECT proxy to override it. Jump hosts are only available for SSH.

- **Update checks and downloads** covers automatic and manual checks, GitHub and Gitee requests, checksums and installers on Windows, macOS and Android. Automatic checks that require a proxy credential wait for vault unlock without consuming the daily check.
- **AI requests** covers desktop chat, regeneration and model calls during takeover. For a local model, select Direct here and let updates continue using the app default.

Both options inherit the app default unless you choose Direct or another saved proxy. Preferences stay on this device and apply to the next check, download or AI request. Direct bypasses system and environment proxies in the HTTP client. VPN or TUN routing can still apply. If a selected proxy becomes unavailable, choose a replacement. LazyTerm never silently switches to direct access. Git sync keeps its existing network settings.

Cancel a running download from About, including one started with Update now. Leaving the page keeps the download running. You can return to cancel it. The app allows 30 seconds to connect and receive response headers and stops after 30 seconds without data. Cancellation and failure discard partial files so you can retry.

If the download finishes just as you cancel, LazyTerm keeps the complete file and waits for you to choose Update now again. Desktop Dev and installed copies can download concurrently without overwriting each other's files. Android checks SHA-256 values received during the permission prompt before installation. Canceling installation or denying permission keeps valid files. You can download a missing, damaged or invalid package again.

If the file is busy or the system cannot check it, choose Update now again later. If Android cannot read APK information, it keeps the file and also offers a fresh download. On macOS, LazyTerm keeps sessions open if disk image verification or opening fails or times out. Startup cleanup removes only unused update packages and partial files at least seven days old.

## Session Tree and Credentials

The session tree stores and organizes reusable configuration:

- Use folders to group connections by project, environment, or customer.
- Create, edit, duplicate, delete, drag-sort, import, and export nodes. A horizontal line marks the insertion point. An outlined folder indicates that the node will move inside it.
- On desktop, click a background session child under an SSH profile to select it. Double-click to connect or switch to an open session. Click empty space to clear selection. Select one background session child at a time. Bulk actions on saved nodes exclude background session children.
- Remote profiles prefer `credentialId` references instead of storing plaintext passwords or private-key contents in normal configuration.
- The credential vault encrypts sensitive fields with AES-GCM and supports optional master-password protection.
- While a master-password vault is locked, only credential metadata is visible and dependent connections cannot obtain the encrypted secrets.
- When editing RDP and VNC profiles, choose a saved credential or change or clear a manual password. “Allow revealing saved connection passwords” defaults to off and inherits the previous SSH preference on upgrade. When enabled, unlock the vault to reveal original passwords while editing SSH, RDP and VNC profiles.

## SSH background mode and background sessions

Desktop and Android call terminals hosted by tmux or LazyTerm Agent **background sessions**. The tab dialog and session tree creation dialog default to LazyTerm Agent. You can switch to tmux.

- **Session tree.** Choose **Fetch background sessions** on an SSH profile to see both providers. Double-click on desktop or tap on Android to resume or focus an open pane. Choose a provider under **New background session…**. Both providers create a detached session without opening a tab or running the client startup command.
- **Connected tab.** Enable background mode. The dialog loads sessions for the selected provider. Choose **New session** and enter a name (optional for Agent, required for tmux), or select a session from the list below. Creating or resuming reconnects SSH. Existing jobs stay in the original shell. Start Codex after entering the background session.

- **Versions and updates**　Background mode shows the remote Agent executable version. It offers updates only when the bundled version is newer and warns about possible downgrades during confirmation. Older builds may show **Version unknown**. Updates require confirmation and leave running hosts unchanged.
- **Install**　Choose **Install bundled Agent…** to detect the host architecture. Check the host, account, path, SHA-256 and replacement warning before confirming. Installation uses the current SSH connection and writes to `$HOME/.local/bin/lazyterm-agent`, then refreshes sessions. No automatic deployment, reconnect or session creation. Supports [Linux ARM64, ARMv7 hard-float and x86_64](../developer/linux-agent.md).

- **Names.** LazyTerm Agent accepts 1–128 ASCII letters, digits, hyphens or underscores. Leave blank to use the ID. Names are case-sensitive and unique among running Agents in the same account and network namespace. Avoid sensitive names because system socket lists may expose them. Confirm an Agent update if the installed version lacks naming support.
- **Rename.** Right-click or long-press a background session in the tree and choose **Rename**, or use the pencil in the background mode resume list. Enter 1–128 ASCII letters, digits, hyphens or underscores and confirm. Both providers update the remote name and preserve jobs, local tags and pin bindings. You can name an unnamed Agent session. Its ID stays the same. Older hosts cannot be upgraded in place.
- **Detach.** With LazyTerm Agent choose **Detach background session (keep jobs running)** in the tab menu or press Ctrl+]. Automatic reconnect stops. Disabling background mode cancels future automatic attachment while leaving the current attachment intact. Exit the hosted shell explicitly to end it.
- **Resume.** LazyTerm Agent always uses the original 16-digit ID. With background mode enabled, choose Reconnect after detaching to return to the original ID. Alternatively, open a fresh SSH tab using the same account and route, then select the ID in background settings. Unexpected disconnects retry the original ID. Resuming skips SSH startup commands. The new Agent retains the screen and up to 500 scrollback lines in remote memory only. After restart a pinned tab reattaches only to its original ID on the same target. A missing session is never recreated. Duplicates and templates omit this ID.
- **Takeover.** Both providers use **Take over attached background sessions** in connection settings. It defaults to off and retains your previous tmux choice. When enabled, resuming detaches other clients and keeps jobs running. LazyTerm focuses an existing local pane when available.
- **Tags and termination.** Edit local tags in the resume list or connected tab menu. Choose **End remote background session…** from the session tree or connected tab and verify the account, name and ID before confirming. This closes the terminal and stops foreground jobs. Sessions created before an upgrade keep their original hosts. If an ID remains listed but remote termination fails, return to the original tab or resume by ID. Save your work, quit any foreground program such as Codex, run `exit` in the hosted shell and refresh the list. Ctrl+] only detaches.

## Tabs, Split Panes, and Workspace Templates

The central workspace supports:

- Multiple tabs with drag-and-drop ordering. Release at the vertical line to place a tab. On mobile, reorder within the tab bar. Releasing outside it cancels the reorder.
- Arbitrarily nested horizontal and vertical split panes. On desktop, drag a tab over a pane in another workspace. Release in the highlighted half to move the entire source workspace to that side.
- A mix of local terminal, SSH, RDP, VNC, and other views in one workspace.
- Pane focus, ratio adjustment, maximize operations, and per-pane font zoom.
- Saving multi-pane session groups as workspace templates.

Ordinary tabs close when you exit. Right-click to pin a tab and save its connection settings and pane layout. LazyTerm attempts to reconnect pinned tabs after vault unlock on the next launch. To reopen a group on demand, save a split workspace as a template. Templates retain session definitions, layout, ratios, focus and pane font sizes without plaintext credentials.

## Custom Layout and View Modes

Tabs appear at the top and quick commands can appear at the bottom. Arrange sessions, history and the AI assistant in the left or right sidebar and adjust size and order. Choose the SFTP side separately.

LazyTerm provides three mutually exclusive view modes:

- `normal`: shows interface regions according to the user's slot configuration.
- `focus`: hides the left, right, and bottom slots while retaining the title bar and top tabs.
- `immersive`: hides the title bar and all slots so the session area fills the window.

## Terminal Experience

The terminal view is built on xterm.js:

- Themes, fonts, font size, opacity, and background images.
- Copy, paste, right-click behavior, and per-pane font zoom.
- Terminal-buffer search with case-sensitive, whole-word, and regular-expression options.
- Command history, quick commands, and optional autocomplete. On mobile, tap a history entry to run it. Long press or tap the more button to broadcast or delete it. Broadcasts require confirmation. Android also lets you copy, edit and run, or save the entry as a quick command.
- In the mobile terminal key bar editor, drag the six-dot grip on the left of a key and release at the outlined position. The new order takes effect immediately.
- Drag a command in the bottom bar to reorder it. A vertical line marks the insertion point in bar mode and an outline marks the target in panel mode. Dragging updates the order in the manager without sending a command.
- In the quick command manager, drag the command text, timestamp or six-dot grip on the right. Release at the insertion line to reorder. On touch screens, press and hold before dragging. Click the command text to edit it.
- An optional command timeline for locating submitted commands.
- The SSH terminal can show OSC 9 notifications sent by remote programs. When the remote shell emits OSC 633 start and finish events, commands that reach the configured duration can trigger an in-app or system notification. Neither notification is available in background sessions using tmux.
- Automatic selection of a compatible rendering path when opacity or a background image is enabled.

## SFTP File Transfers

SSH profiles support independent SFTP operations:

- After choosing upload or download from an SSH session, use the SFTP icon in the title bar to show or hide the file manager. The module is on the right by default. Use **Settings → Layout → Sidebar modules** to move it to the left.
- Drag local files or folders over the SFTP sidebar and release when the upload hint appears. Review the list before starting the upload.
- Only uploads write to the remote host, creating directories as needed. For each file that already exists, choose **Overwrite** or **Skip**. Skipping keeps the remote file and continues with the remaining items.
- The path field shows the directory resolved by the server. Relative paths start in the remote home directory. Transfers use the directory you are browsing.
- Recursive downloads preserve empty directories. When a local file already exists, choose **Overwrite**, **Skip**, or **Stop download**. The original stays in place until the new file finishes writing.
- LazyTerm checks the local destination again before replacing it. If it detects a change, replacement, or deletion, the download stops. Overwriting a symbolic link replaces the link itself and leaves its destination unchanged. On Linux and macOS, overwriting a regular file preserves its read, write, and execute permissions.
- An unanswered file conflict prompt stops the transfer after 10 minutes.
- Show total and current-file progress.
- Cancel an active upload or download. Canceling an upload leaves the data already written on the remote host, so the current file may be incomplete.

When opened from an active SSH tab, SFTP reuses the authenticated SSH connection and keeps its SFTP session for the panel lifetime. When opened from a saved SSH profile, it creates a separate connection. Collapsing the panel does not cancel transfers, and SFTP still does not require an open terminal session.

## Graphical Remote Desktops

### RDP

- **FreeRDP**: renders into an embedded LazyTerm canvas and participates in normal tabs and panes.
- **MsTscAx**: Windows only; an independent sidecar hosts Microsoft's RDP ActiveX control.

Both paths share application-level connection state and reconnect behavior, but their presentation pipelines differ. See [RDP architecture](../developer/rdp-architecture.md) for details.

### VNC

VNC uses LibVNCClient FFI and supports region updates, remote cursors, clipboard synchronization, text input, key sequences, refresh requests, and server-supported desktop resizing.

RDP and VNC apply `interactive`, `balanced`, `background`, or `suspended` quality budgets according to focus and visibility, reducing background-session resource use.

## AI Assistant

The AI module connects to an OpenAI-compatible endpoint:

- Manage multiple service profiles in AI settings with a base URL, model and API key.
- Stream responses, stop generation, regenerate, and render Markdown.
- Insert a full response code block or a selection within it into the focused character terminal; multiline insertions require confirmation.
- Choose whether to include the current topic history as continued context.
- Store the API key in the credential vault; AI configuration does not persist the key in plaintext.

Regular chat does not automatically read your terminal. For session control, choose a connected SSH session or ordinary local terminal, enter a goal and confirm the shell and permission. **Session control sends terminal output and command results to the selected model service.**

The default permission runs only allowlisted read-only commands automatically and asks for the rest. You can require approval for each command or grant full control, including writes and destructive actions without individual approval. Collapsing the assistant keeps a run active and pending commands still wait for approval. Manual input or the stop control ends session control. Commands already sent may keep running.

## Configuration Sync and Updates

- `localStorage` is the source of truth for user configuration.
- Selecting a Git repository saves its location. Sync writes the configuration to `lazy-term-config.json`. Push commits only that file, then pushes the current branch.
- After a pull, LazyTerm validates the configuration bundle and reloads only after a successful import. Reloading disconnects active sessions.
- Restoring a JSON backup validates session profiles, saved proxies, quick commands and credentials first. If the backup uses a master password, enter it to verify the vault. If a Git folder is configured, confirming the restore also updates its configuration file.
- SSH, RDP, VNC, and Telnet ports must be whole numbers from 1 to 65535. JSON backup and Git sync check these ports. When an older configuration contains an invalid port, correct the named session and retry.
- Windows, macOS and Android select the newer matching installer published on GitHub or Gitee and prefer GitHub for equal versions. Checks can find an update even if the installer host is unreachable. Download errors appear when you start the download. If GitHub cannot be checked and Gitee has no newer installer, About & Updates reports that the latest version could not be confirmed. Try checking again later.
