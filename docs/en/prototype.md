# LazyTerm Prototype

> [简体中文](../prototype.md) | **English** · [Docs](./README.md) · [Prototype SPEC](./spec/prototype.md) · [Review process](./process/prototype.md)

## Launch the desktop prototype

With the project's Node.js, npm, Rust, Tauri and Windows WebView2 environment ready, run this command from the repository root.

```powershell
npm run tauri:dev:prototype
```

The app starts in Product demo with Daily development selected. The bottom bar shows the mode, environment and memory notice. **Use sample data and never enter real credentials.** Every host is simulated. Window operations and explicit copy and paste still use the desktop host.

## Explore B1

| Entry | Action and outcome |
| --- | --- |
| Scenarios → SC-01 | Open `web.demo` and try `help`, `ls -la` and `cat README.txt`. Repeating focuses the existing scenario tab |
| SC-02 | Open `auth-failed.demo` and see authentication rejected. Retry manually or close the tab |
| SC-03 | Select a connected SSH session and interrupt it once. Observe recovery and pending input. Closing the tab stops recovery |
| SC-04 | Choose `web.demo` or `database.demo`, double-click `uploads` in SFTP and start a sample upload. Once finished, run `cat ~/uploads/sample-upload.txt` on that host. Repeating replaces the virtual sample. Switch to download and select files. Downloads never write locally |

Browsing does nothing until you trigger a scenario. Dismiss its marker with × to keep sessions and files. Collapsing SFTP keeps transfers active. Cancel in the panel or wait for completion before changing targets. Manual paths include the session tree, context menus and `demo-disconnect`. Explore simulated local terminals, splits, search and quick commands. The sample shell uses English output and supports history, backspace, Ctrl+C, Ctrl+L and multiline paste. Paths with spaces, real programs, pipes and redirection are unsupported.

Click **LazyTerm Prototype** to open Mode & environment. ENV-01 starts with the welcome page and tree root. ENV-02 has three simulated hosts. Review the source, target and data loss before switching. Esc cancels. Confirming discards sessions, tasks, settings and virtual changes. **Reset immediately clears temporary data** and retains the valid mode, revision and environment. Ordinary refresh and restart return to Product demo in ENV-02.

## Requirement previews and distribution

Only the local prototype development server loads the [candidate manifest](../../src/prototype/review/candidates.ts). Entries include a requirement ID, revision, bilingual name, scenarios and limits. Use `activate` to load candidate modules lazily after selection. The bar shows the active ID and revision. Return to Product demo from Mode & environment. B1 scenarios are now in Product demo. Preview is disabled with no candidates. Other protocols, AI, real Git, import/export, updates and mobile previews are outside B1.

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
