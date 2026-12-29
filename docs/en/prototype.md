# LazyTerm Prototype

> [简体中文](../prototype.md) | **English** · [Docs](./README.md) · [Prototype SPEC](./spec/prototype.md) · [Review process](./process/prototype.md)

## Launch the desktop prototype

With the project's Node.js, npm, Rust, Tauri and Windows WebView2 environment ready, run this command from the repository root.

```powershell
npm run tauri:dev:prototype
```

The app starts in Product demo with Daily development selected. The bottom bar shows the mode, environment and memory notice. **Use sample data and never enter real credentials.** Every host is simulated. Window operations and explicit copy and paste still use the desktop host.

## Local review · REQ-0001 B3 p1

Open **LazyTerm Prototype → Mode & environment → Requirement preview → REQ-0001 · B3 p1**, select **ENV-03 Operations desk** and confirm. Open **Scenarios → Operations & data** for SSH authentication, proxies, background sessions, transfers, credentials, backups and virtual Git. The sample login password and initial vault lock password are both `demo`. See the [B3 walkthrough in Chinese](../requirements/REQ-0001/PROTOTYPE.md#b3-体验路径).

Use SC-13 for simulated background management and SC-15 for virtual data operations. SC-14 uses the SFTP sidebar with per-file conflict decisions. To return to Product demo, select ENV-01 or ENV-02. Confirming the switch discards all temporary workspace data. The sections below describe Product demo.

## Workspace & settings

In Product demo, click **Scenarios → Workspace & settings** in the bottom bar. Browse descriptions on the left and use the buttons on the right to start. No requirement preview is needed.

| Scenario | Action and outcome |
| --- | --- |
| SC-06 Welcome & session tree | Expand the tree, right-click the root to create a folder or connection, then drag, rename and delete. Use ENV-01 to start with Welcome and an empty tree |
| SC-07 Panes & templates | Open three panes, resize them and run `hostname` in each. Right-click the tab to save it as a workspace. Open an independent copy from the tree. Repeating focuses the original tab until closed |
| SC-08 Connection forms | Create a saved node, right-click to edit and double-click to launch. Quick connect can preselect a type without saving it. Only local and SSH sessions run. RDP, VNC, Telnet and serial support forms, saving and editing. Launching explains the limitation. COM3 and COM7 are samples |
| SC-09 Shells & commands | Open local and SSH terminals. Run `demo-logs` for 600 lines and search for WARN. Try local `exit` to observe restart. Use SSH `demo-notify` for an in-app alert. The `demo-wait` command runs for the threshold plus two seconds. Ctrl+C cancels it. SSH notification preferences and threshold apply |
| SC-10 Settings & alerts | Change language, theme, layout and terminal settings. Enable backgrounds and choose or replace a built-in sample. Add sample notifications and click the title bar bell. Simulate a failed check, retry and download in About. Reopen to cancel. No files are downloaded or installed |

## SSH & SFTP

| Entry | Action and outcome |
| --- | --- |
| Scenarios → SSH & SFTP → SC-01 | Open `web.demo` and try `help`, `ls -la` and `cat README.txt`. Repeating focuses the existing scenario tab |
| SC-02 | Open `auth-failed.demo` and see authentication rejected. Retry manually or close the tab |
| SC-03 | Select a connected SSH session and interrupt it once. Observe recovery and pending input. Closing the tab stops recovery |
| SC-04 | Choose `web.demo` or `database.demo`, double-click `uploads` in SFTP and start a sample upload. Once finished, run `cat ~/uploads/sample-upload.txt` on that host. Repeating replaces the virtual sample. Switch to download and select files. Downloads never write locally |

Browsing does nothing until you trigger a scenario. Dismiss its marker with × to keep sessions and files. Collapsing SFTP keeps transfers active. Cancel in the panel or wait for completion before changing targets. Manual paths include the session tree, context menus and `demo-disconnect`. Explore simulated local terminals, splits, search and quick commands. The sample shell uses English output and supports history, backspace, Ctrl+C, Ctrl+L and multiline paste. Paths with spaces, real programs, pipes and redirection are unsupported.

Click **LazyTerm Prototype** to open Mode & environment. ENV-01 starts with the welcome page and tree root. ENV-02 has three simulated hosts. Review the source, target and data loss before switching. Esc cancels. Confirming discards sessions, tasks, settings and virtual changes. **Reset immediately clears temporary data** and retains the valid mode, revision and environment. Ordinary refresh and restart return to Product demo in ENV-02.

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

[Vite](../../vite.config.ts) selects [src/prototype](../../src/prototype/main.tsx) and substitutes connectors, virtual SFTP, in-memory `appStorage` and external services. Route new persistence through that interface. Check the separate sidebar when changing production SFTP. Keep TypeScript paths and [Tauri configuration](../../src-tauri/tauri.prototype.conf.json) in sync. Rust uses `--no-default-features --features prototype` without FreeRDP, LibVNCClient or an RDP sidecar. Prototype registers no protocol commands, filesystem, HTTP or notification plugins. Asset scope is empty and CSP excludes asset URLs.

Follow [verification rules](../../AGENTS.md#验证约定). Use `tsc -p tsconfig.prototype.json --noEmit` and `cargo check`. For prototype Rust checks set process-local `TAURI_CONFIG` to the prototype JSON and `CARGO_TARGET_DIR` to the prototype directory. Restore both afterwards. Packaging is outside default verification.
