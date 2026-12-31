# LazyTerm Prototype

> [简体中文](../prototype.md) | **English** · [Docs](./README.md) · [Prototype SPEC](./spec/prototype.md) · [Review process](./process/prototype.md)

## Launch the desktop prototype

With the project's Node.js, npm, Rust, Tauri and Windows WebView2 environment ready, run this command from the repository root.

```powershell
npm run tauri:dev:prototype
```

The app starts in Product demo with Daily development selected. The bottom bar shows the mode, environment and memory notice. **Use sample data and never enter real credentials.** Every host is simulated. Window operations and explicit copy and paste still use the desktop host.

## Mobile & edge cases

In **LazyTerm Prototype → Mode & environment**, stay in **Product demo**. Select a platform, size and environment, then confirm. Open **Scenarios → Mobile & edge cases**. You can also preselect a destination from a scenario before confirming. Local and distributed prototypes share these entry points.

- **SC-20 Mobile preview**  Select Android or iOS with ENV-01 for an empty tree or ENV-02 for daily use. In ENV-02, open `web.demo` and type `echo hello` without pressing Enter. Rotate, switch to a tablet or toggle the keyboard inset, then send with your hardware keyboard. Try SSH tabs, virtual keys, history, quick commands and settings. Android Back handles in-app navigation only. Check IME, safe areas, background services, permissions and performance on real devices.
- **SC-21 Failure cases**  Desktop ENV-07 uses `demo` for the initial vault password and `login.demo` password. Unlock, inspect the failed upload and `timeout.demo` timeout, then choose Retry manually. Try Drop once or Exhaust retries. You can also start a takeover on `timeout.demo` with per-command approval and ask for the host name. While approval is pending, return to SC-21 and select Lock and queue to handle unlock, login and a file conflict. The × in the bar releases faults and cancels this scenario’s upload. Stop manual takeover in the assistant.
- **SC-22 Dense workspace**  Desktop ENV-05 starts with 120 grouped hosts, 12 long tabs and an additional three-pane workspace. Expand folders, hover over names, locate logs and scroll or pause. The × in the bar pauses logs and keeps sessions. Jump to a session, mark notices read or clear the notification center. Refill notices restores and updates the same 32 entries.

Resizing on the same platform keeps sessions and drafts. Reselect the environment if it is incompatible. Use Mode & environment above the device to return to desktop. If loading fails, reset to retry or return to desktop.

## Remote & AI

In **Product demo**, select **LazyTerm Prototype → Mode & environment** in the bottom bar. Choose **ENV-04 Remote office** or **ENV-06 AI development** and confirm, then open **Scenarios → Remote & AI**. No requirement preview is needed.

| Scenario | Actions and feedback |
| --- | --- |
| SC-16 Remote desktops | ENV-04 opens RDP, VNC and SSH. Click office.demo to type. Use RDP tools at the top right for key sequences and right-click the tab to fit the window. On studio.demo, right-click for key sequences and resize the window. Try rejection or interrupt a connected session to observe recovery. Close the tab to end a session |
| SC-17 Telnet & serial | Log in to router.demo with `demo` / `demo`, retry after a mistake, then enter `help`. Start serial Quick connect with an empty or failed scan. Type COM7, refresh, check settings and connect. Send `PING` for `PONG`. COM9 simulates a busy port |
| SC-18 AI conversations | ENV-06 opens two SSH panes, the assistant and history. Choose guide for multiple lines, quick for a short reply and offline to simulate failure. Stop during generation or switch back to guide and regenerate after a failure. Toggle linked context or clear the conversation. Other environments can load presets on demand if no profiles exist |
| SC-19 Insert & take over | Focus a connected terminal. Check the target before inserting multiple lines. Existing line breaks may submit earlier lines. No extra Enter is sent. Use Ctrl+C to clear a draft. Start takeover of web.demo with per-command approval and ask for the host name. Change focus and approve once. Try rejection, stop, manual input on the original terminal or disconnection. Reconnection does not renew approval |

Desktops, ports and assistant replies are simulated in memory. Takeover displays only the bound terminal’s `hostname` result. No system commands run or external models are contacted. Native child windows and remote clipboard sync are unavailable.

## Operations & data

In **Product demo**, click **LazyTerm Prototype → Mode & environment → ENV-03 Operations desk** and confirm. The left `web.demo` and right `database.demo` terminals show logs. SFTP opens for the left host. Open **Scenarios → Operations & data**. You can also use ENV-02 and open the matching terminals yourself.

| Scenario | Actions and outcomes |
| --- | --- |
| SC-11 Login & trust | Log in to `login.demo` with a shared Demo credential, password `demo`, or key text `DEMO-KEY` and passphrase `demo`. Cancel and reconnect. Trust A, change to B and observe rejection. Try automatic updates, failed writes and forgetting the sample key |
| SC-12 Proxy & jump | Connect to `intranet.demo` over HTTP, SOCKS5 or an SSH jump host. The jump password is `demo`. Target login is preset. Try missing references, rejected authentication and forwarding, then retry. Manage proxies and Quick connect use shared forms. Default, update and AI proxy choices are independent and make no requests |
| SC-13 Background sessions | Switch between Agent and tmux. Try missing, older and failed detection states. Confirming installation changes only the sample version. From tree leaves a task detached. From tab opens a separate terminal. Use the same name for both providers. Run `cd logs`, detach from the list or with Ctrl+], resume and run `pwd`. Closing a tab keeps the task. Confirm termination or run `exit` to end just that instance |
| SC-14 Transfers | Open `uploads` and upload two batches. Cancel or simulate failure per task. Overwrite, skip or stop on conflict. Esc skips. Completed items stay. Use `ls ~/uploads` or `cat ~/uploads/sample-upload.txt` on `web.demo` to check the batch. Download `empty` or several files under `logs` twice to see file conflicts |
| SC-15 Vault & data | Add, edit and delete credentials. First lock sets the sample master password to `demo` unless one already exists. Export to virtual `backup.json` and confirm restore. Clearing credentials keeps sessions. Clearing app data also clears the tree, proxy list and quick commands. Both retain settings and backups |
| SC-15 Git | Select stores only `memory://ops`. Sync writes the local file. Push uses that existing file. After pushing, change configuration, pull the invalid sample, then pull the valid revision. The invalid sample changes only the repository. Successful import applies configuration and disconnects simulated sessions |

Use SC-13 and SC-15 for background management and virtual data operations. Instances retain the working directory and command history. The demo does not run detached processes, install software, use system files or execute Git.

## Workspace & settings

In Product demo, click **Scenarios → Workspace & settings** in the bottom bar. Browse descriptions on the left and use the buttons on the right to start. No requirement preview is needed.

| Scenario | Action and outcome |
| --- | --- |
| SC-06 Welcome & session tree | Expand the tree, right-click the root to create a folder or connection, then drag, rename and delete. Use ENV-01 to start with Welcome and an empty tree |
| SC-07 Panes & templates | Open three panes, resize them and run `hostname` in each. Right-click the tab to save it as a workspace. Open an independent copy from the tree. Repeating focuses the original tab until closed |
| SC-08 Connection forms | Create a saved node, right-click to edit and double-click to launch. Quick connect can preselect a type without saving. Local, SSH, RDP, VNC, Telnet and serial sessions run in memory. ENV-04 includes samples for the last four. Sending history or quick commands to all skips graphical and disconnected sessions |
| SC-09 Shells & commands | Open local and SSH terminals. Run `demo-logs` for 600 lines and search for WARN. Try local `exit` to observe restart. Use SSH `demo-notify` for an in-app alert. The `demo-wait` command runs for the threshold plus two seconds. Ctrl+C cancels it. SSH notification preferences and threshold apply |
| SC-10 Settings & alerts | Change language, theme, layout and terminal settings. Enable backgrounds and choose or replace a built-in sample. Add sample notifications and click the title bar bell. Simulate a failed check, retry and download in About. Reopen to cancel. No files are downloaded or installed |

## SSH & SFTP

| Entry | Action and outcome |
| --- | --- |
| Scenarios → SSH & SFTP → SC-01 | Open `web.demo` and try `help`, `ls -la` and `cat README.txt`. Repeating focuses the existing scenario tab |
| SC-02 | Open `auth-failed.demo` and see authentication rejected. Retry manually or close the tab |
| SC-03 | Select a connected SSH session and interrupt it once. Observe recovery and pending input. Closing the tab stops recovery |
| SC-04 | Choose `web.demo` or `database.demo`, double-click `uploads` in SFTP and start a sample upload. Once finished, run `cat ~/uploads/sample-upload.txt` on that host. Repeat to decide per-file conflicts as in SC-14. Switch to download and select files. Downloads never write locally |

Browsing does nothing until you trigger a scenario. Dismiss its marker with × to keep sessions and files. Collapsing SFTP keeps transfers active. Cancel in the panel or wait for completion before changing targets. Manual paths include the session tree, context menus and `demo-disconnect`. Explore simulated local terminals, splits, search and quick commands. The sample shell uses English output and supports history, backspace, Ctrl+C, Ctrl+L and multiline paste. Paths with spaces, real programs, pipes and redirection are unsupported.

Click **LazyTerm Prototype** to open Mode & environment. ENV-01 starts with the welcome page and tree root. ENV-02 has three simulated hosts, proxies and credentials. ENV-03 also opens split log terminals and SFTP. See [Remote & AI](#remote--ai) for ENV-04 and ENV-06. See [Mobile & edge cases](#mobile--edge-cases) for mobile, ENV-05 and ENV-07. Review the source, target and data loss before switching. Esc cancels. Confirming discards sessions, tasks, conversations, takeover permissions, settings and virtual changes. **Reset immediately clears temporary data** and retains the valid mode, revision, platform, size and environment. Ordinary refresh and restart return to desktop Product demo in ENV-02.

## Requirement previews and distribution

Only the local prototype development server loads the [candidate manifest](../../src/prototype/review/candidates.ts). Entries include a requirement ID, revision, bilingual name, scenarios and limits. Use `activate` to load candidate modules lazily after selection. The bar shows the active ID and revision. Return to Product demo from Mode & environment. Preview is disabled when the manifest is empty.

| Command | Purpose |
| --- | --- |
| `npm run dev:prototype` | Frontend development server on port 5174. Full window and clipboard support requires the host |
| `npm run tauri:dev:prototype` | Local desktop prototype and reviews |
| `npm run build:prototype` | Explicitly generate the product demo frontend in `dist-prototype/` |
| `npm run tauri:build:prototype` | Explicitly package the desktop prototype in `src-tauri/target-prototype/release/bundle/` |

The distributed executable is `lazyterm-prototype` with identifier `com.lazy.term.prototype`. Windows packaging may download WiX or NSIS on first use. Distribution excludes candidates and leaves the production version unchanged. Old Demo commands are removed. Existing installations and artifacts remain in place.

## Maintenance

[Vite](../../vite.config.ts) selects [src/prototype](../../src/prototype/main.tsx) and substitutes connectors, virtual SFTP, in-memory `appStorage` and external services. Local and distributed prototypes use prototype-only platform and window adapters. A same-origin frame initializes the mobile UI independently. The host controls the viewport and desktop window. Route new persistence through that interface. Check the separate sidebar when changing production SFTP. Keep TypeScript paths and [Tauri configuration](../../src-tauri/tauri.prototype.conf.json) in sync. Rust uses `--no-default-features --features prototype` without FreeRDP, LibVNCClient or an RDP sidecar. Prototype registers no protocol commands, filesystem, HTTP or notification plugins. Asset scope is empty and CSP excludes asset URLs.

Follow [verification rules](../../AGENTS.md#验证约定). Use `tsc -p tsconfig.prototype.json --noEmit` and `cargo check`. For prototype Rust checks set process-local `TAURI_CONFIG` to the prototype JSON and `CARGO_TARGET_DIR` to the prototype directory. Restore both afterwards. Packaging is outside default verification.
