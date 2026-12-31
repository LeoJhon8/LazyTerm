# Project change impact checklist

> [简体中文](../../spec/change-impact.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [CORE-06](../../../SPEC_EN.md#core-06)

**Trace the proposed change first, then use the tables to catch omissions.** Determine scope from the current code each time. File examples help locate implementations without limiting the review. The same rules cover new forms, migrations and independent implementations. Review every relevant entry point and edit only affected implementations.

| Affected capabilities | Cross-check |
| --- | --- |
| [Connection forms](#link-01) · [Session tree and workspaces](#link-02) · [Protocols and connection state](#link-03) | [Credentials, SSH and tmux](#link-04) · [Configuration and migration](#link-09) |
| [Terminals and commands](#link-05) · [Remote desktops](#link-06) · [SFTP](#link-07) · [AI](#link-08) | Revisit [workspaces](#link-02) and [connection state](#link-03) for input targeting, connection replacement, pane changes and closure |
| Any change involving settings, UI, platforms, native capabilities or distribution | [Settings and UI](#link-10) · [Mobile](#link-11) · [IPC, native dependencies and Prototype](#link-12) · [Updates, releases and documentation](#link-13) |

**How to use this list.** Combine all matching rows. Trace a field, action or event from every entry point through reads, execution, writes and reopening. Trace consumers back to producers. For removals and renames, also check old names, storage keys, events, compatibility paths and copy. Ground exceptions in a feature clause, platform constraint or explicit requirement.

## LINK-01

**New Connection, Quick Connect and Edit**　[WORK-01](./workspace.md#work-01) · [UI-07](./frontend-design.md#ui-07) · [CONN-01](./connections.md#conn-01) · [VAULT-02](./data.md#vault-02)

| Entry point | Review together | Preserve these differences |
| --- | --- | --- |
| [New Connection](../../../src/components/dialogs/NewConnectionDialog.tsx) | Welcome events open [SessionEntryDialogs](../../../src/components/layout/SessionEntryDialogs.tsx). The tree uses [SessionModule](../../../src/components/modules/SessionModule.tsx). Check type, defaults, credentials, submission and failure in both | Global creation targets the root. Tree creation respects the target folder. Creating a profile does not launch it |
| [Quick Connect](../../../src/components/dialogs/QuickConnectDialog.tsx) | Check global events, tree, mobile SSH tab action and how `onConnect` assembles the title, target and protocol configuration | Launch immediately under workspace reuse rules without inserting a tree node. Local sessions have a shell picker and a custom form |
| Edit | Follow node type and `initialConfig` into each form, save callback, node name and credential references. Cover saving untouched, changing, explicitly clearing, cancelling and reopening | Keep the protocol fixed, preserve node identity, unchanged fields and other references. Saving edits leaves live connections in place |

New Connection and Quick Connect share [type options](../../../src/components/dialogs/connection-type-options.tsx), [order storage](../../../src/store/connection-type-order.ts), [forms](../../../src/components/dialogs/connection-forms.tsx) and [layout](../../../src/components/dialogs/connection-dialog-layout.tsx). Compare all three entry points for the same protocol whenever one changes.

For [connection type list](../../../src/components/dialogs/ConnectionTypeList.tsx) changes, follow [UI-09](./frontend-design.md#ui-09) and [LINK-10](#link-10) in both dialogs. Check column and grid layouts, clicks and actual drags, the floating preview, and cursor and grip restoration after cancellation. The edit dialog has no type list.

| Change | New Connection | Quick Connect | Edit |
| --- | --- | --- | --- |
| Add, remove or adjust shared fields | Fields, order and visibility | Check the same fields and applicable shortcuts | Check relative order, prefill and retention or clearing of hidden values |
| Defaults or types | New profile defaults | Temporary configuration defaults | Prefer existing values. Distinguish missing legacy fields, empty values and explicit clearing |
| Validation and messages | Required fields, errors, disabled state and submission guards | Align validation and block launch on failure | Check independent save conditions. Failed validation leaves old values intact |
| Storage and credentials | Target folder, creation and credential reference | Check data for this launch without creating a saved node | Update the original node. Distinguish retaining, switching, replacing and detaching references |
| Runtime mapping | Launch from tree after saving | Launch directly | Reopen after editing, then launch from tree |

| Protocol | Check beyond the shared form | Easy-to-miss boundaries |
| --- | --- | --- |
| Local | `LocalForm`, `ShellPicker`, `LocalAdminOption`, default shell, new tab and `LocalConnector` | Working directory, elevation, startup command and interactive options apply differently to direct and custom launches |
| SSH | `SshForm`, `useSshAuthentication`, login prompt, `sshLogin.ts` and `SshConnector` | Separate temporary login choices from saved data. Check key sources, startup command, background mode and tmux |
| RDP | `RdpForm` / `RdpFields`, [RdpConnectDialog](../../../src/components/dialogs/RdpConnectDialog.tsx), `RdpCredentialsDialog` and both backends | Edit prefills independently and shares validation with New and Quick Connect. Runtime credential retry and profile editing have different scopes |
| VNC | `VncForm` / `VncFields`, [VncConnectDialog](../../../src/components/dialogs/VncConnectDialog.tsx) and `VncConnector` | Check password retention, clearing, replacement and credential selection. Keep VNC authentication requirements |
| Telnet | `TelnetForm`, `NetworkAddressFields`, [TelnetConnectDialog](../../../src/components/dialogs/TelnetConnectDialog.tsx) and `StreamConnector` | Edit preserves other saved fields. Check host, nickname, port conversion and submission conditions |
| Serial | `SerialForm` / `SerialFields`, [SerialConnectDialog](../../../src/components/dialogs/SerialConnectDialog.tsx), device enumeration and `StreamConnector` | Check initial loading and refresh under [WORK-01](./workspace.md#work-01). If `COM1` is first, preserve a prefilled `COM3` or a manually entered `COM5` while loading. Only an empty device name takes `COM1` |

**Submission coverage.** For RDP, VNC, Telnet and serial, all three entry points use [canSubmitConnectionForm](../../../src/components/dialogs/connection-form-validation.ts) for both the primary button and the submit handler. Review these cases under [UI-07](./frontend-design.md#ui-07).

- With a valid port, clearing the RDP host or username or the VNC host must disable the button. Restoring valid input enables it again.
- For Telnet and serial, check Enter in the name field, clicking the primary button and cancelling. Refreshing serial ports must never save. The local shell picker in Quick Connect keeps its separate `onAction`.

**Follow actual use.** Compare Quick Connect's configuration with `getSessionDataForNode` in `SessionModule` when launching a saved node. Check duplication, pinning, templates, restoration, reconnection and Connector arguments. For network ports also check [network-port.ts](../../../src/lib/network-port.ts) and profile and template validation in [configImport.ts](../../../src/services/configImport.ts). Only SSH applies on mobile.

## LINK-02

**Session tree, tabs and workspaces**　[WORK-01 through WORK-05](./workspace.md) · [UI-06](./frontend-design.md#ui-06)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Node structure, names and actions | `SessionTreeRow`, `SessionModule`, [ssh-profiles.ts](../../../src/store/ssh-profiles.ts), search, context menus, multi-select, drag, copy and import | Check root, parentage, order, rename and credential references. Distinguish deleting a node from closing a session |
| Session tree selection | Trace the selected target through rows, menus, bulk actions, outside clicks, credential resolution and the [tmux cache](../../../src/store/ssh-tmux-sessions.ts). Cross-check [LINK-04](#link-04) and [LINK-10](#link-10) | Check switching between node multi-selection and one background session child, identical names under different profiles, context menus, sorting, refresh and removal. Selection alone must not connect or target parent profiles in bulk actions |
| Launch, reuse and duplication | Welcome, single and batch tree launches, Quick Connect, `TabBar` creation and duplication, [session-launch.ts](../../../src/lib/session-launch.ts), `tabs.ts` and `panes.ts` | Check first eligible reuse, pinning and interactive local exceptions. Duplicates run independently. Desktop and mobile plus buttons serve different purposes |
| Splits, focus, drag and close | `TabBar`, `SortableTab`, `PaneContainer`, `PaneView`, [panes.ts](../../../src/store/panes.ts), tab drag state and resize coordination | Check moving a whole tree, ratios, maximize, rename, single and batch closing and cancellation. Focus affects input and quality. Layout changes preserve connections |
| Pins and templates | `WorkspaceTemplateDialog`, [workspace-template.ts](../../../src/lib/workspace-template.ts), [pinned-tabs.ts](../../../src/lib/pinned-tabs.ts), restoration after unlock and legacy data | Check trees, font overrides, focus, startup command options, SSH attachment and credentials. Ordinary tabs, restored snapshots and explicitly opened templates differ in lifetime and sync scope |
| Slots, sidebars and view modes | `default-slot-config.ts`, `slot-config.ts`, `activity-registry.tsx`, `LayoutSettings`, `SlotManager`, title bar, top/bottom slots, hover bar and `useViewMode` | Check normal, focus, immersive and reclaimed space. Check focus across instances, key routing and listener cleanup under [UI-10](./frontend-design.md#ui-10). Separate the dynamic SFTP target from its persisted side. Collapsing a panel preserves tasks |

## LINK-03

**Protocols and connection lifecycle**　[CONN-01 through CONN-04](./connections.md) · [CORE-02 and CORE-03](../../../SPEC_EN.md#shared-constraints)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Add, change or retire a protocol | [terminal.ts](../../../src/types/terminal.ts), [LINK-01](#link-01), tree and tab icons, platform filtering, [ConnectorFactory](../../../src/connectors/ConnectorFactory.ts), `PaneView`, [LINK-09](#link-09) and [LINK-12](#link-12) | Compare saved profiles, temporary sessions and backend capabilities. Specify how retired entry points affect existing nodes, templates, snapshots and imports |
| State, readiness and errors | Connector events, `ConnectionStateEmitter`, `ConnectionReadinessBarrier`, [ConnectionSupervisor](../../../src/services/connection/ConnectionSupervisor.ts), [tabs.ts](../../../src/store/tabs.ts), `connectionErrors.ts` and presentation | Check registration before startup, stage and health, error classes, tab summaries, desktop overlays and mobile status. Ignore stale generations and distinguish a first frame from connectivity |
| Failure and recovery | Initial attempt, loss after success, automatic and manual reconnect, authentication waits, offline queue, network return, cancel and close | Distinguish waiting from consuming retries, stable reset, serial devices from network failures and local process exit. No queued restart after termination |
| Replacement or teardown | `tabs.ts`, `ConnectionQualityScheduler`, listeners, timers, IPC channels, Rust resources, pending dialogs, AI bindings, SFTP, tmux and background counts | Review reconnect, pane removal, tab close and exit separately. A logical session can survive. Old callbacks, task authority and native handles must not transfer to the new connection |

## LINK-04

For [SSH proxies](./connections.md#ssh-04), check settings, all three forms, credentials, jump nodes, reconnects, independent and reused tmux, SFTP fallback, mobile, templates and backups. Compare live and configured routes after same-ID endpoint or jump edits. Check credential limits, disconnect and timeout classification, and transfer readiness after SFTP recovery.

**Vault, authentication, host trust and tmux**　[VAULT-01 and VAULT-02](./data.md) · [SSH-01 through SSH-04](./connections.md#ssh-01) · [DESK-02](./remote-desktop.md#desk-02)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Vault or secret types | `CredentialSettings`, unlock dialog, [credentials.ts](../../../src/store/credentials.ts), `credential-vault.ts`, `credentialProfileMigration.ts`, startup, backup and Git | Distinguish shared, connection-specific and AI credentials. Check lock, cancellation, migration failure, write failure and explicit clearing separately. Keep plaintext out of logs, prompts and exports |
| Save, replace, delete or reveal passwords | SSH / RDP / VNC entry points, manual input and shared selection, `secureConnectionConfig`, templates, pinned tabs, live references and settings migration | Check separate writes when shared, no refill after clearing, detached references, reveal toggle and unlock state. Temporary login and native RDP retries leave shared credentials intact |
| SSH login or trust | Forms, `SshPasswordPromptDialog`, key files, [sshLogin.ts](../../../src/services/connection/sshLogin.ts), `SshConnector`, `ssh.rs`, `ssh_auth.rs` and independent or reused SFTP and tmux paths | Check timeout start, empty password versus cancel, automatic and manual retry choices, first and changed keys and mobile storage. Distinguish authenticated reuse from fresh authentication |
| Background sessions | Combined lists, provider selection and detection states in tree creation and tab background mode (UI-07), shared creation row and resume list in tabs, provider-aware resume, remote rename and name references, Agent control channel and legacy host diagnostics, detached creation, activity, attachment and takeover, end confirmation, local cache and tags, regular and immersive tooltips, settings, tree management, tab controls, `ssh-tmux.ts`, [sshTmuxSessions.ts](../../../src/services/connection/sshTmuxSessions.ts), session cache and tags, `ssh/tmux.rs`, pinned restoration, notifications and AI | Distinguish requested mode, actual attachment, disconnect and explicit termination. Check that plain SSH cannot enable background mode alone, legacy snapshots without targets open ordinary SSH, target identity, detachment, startup on restore and reconnect after termination. Android foreground service is separate under [LINK-11](#link-11) |

## LINK-05

**Character terminals, commands and notifications**　[TERM-01 through TERM-03](./terminal.md) · [WORK-03](./workspace.md#work-03) · [AI-02](./ai.md#ai-02)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Display and data flow | `TerminalSettings`, `TerminalDisplaySettings`, [TerminalViewClass](../../../src/components/terminal/TerminalViewClass.tsx), `terminal-runtime.ts`, pane zoom, Connector and Rust output decoding | Check output, resizing and cleanup for local, SSH, Telnet and serial. Distinguish global, pane and snapshot font sizes. See [LINK-10](#link-10) for colors, backgrounds and rendering |
| Input, selection, clipboard, links and search | Keyboard, context menu and quick copy/paste, touch and IME, `terminal-paste.ts`, `wrapped-terminal-links.ts` and `TerminalSearchBar` | Check focus, shortcuts without selection, line endings, wrapped links and search scope. Keep SSH paste conversion specific to SSH. See [LINK-06](#link-06) for graphics |
| History and quick commands | `HistoryModule`, `MobileHistoryRow`, `QuickCmdBar` bar and panel modes, `QuickCommandManagerDialog`, `history.ts`, `quick-commands.ts`, mobile entry points, completion sources and import/export | Cover creation, saving from history, editing, deletion, ordering and single/broadcast actions. Return handling, confirmation, deduplication and sync differ. Skip unavailable and graphical targets |
| Completion and timeline | `AutocompleteTerminalAddon`, `TerminalAutocompleteUI`, `completion-insertion.ts`, command parsing and submission events, `CommandTimelineController` and `TerminalTimeline` | Check source toggles, replacement at the cursor, accept/cancel, command boundaries and scrollback positions. Distinguish insertion from execution |
| Notifications | OSC 9, OSC 633, `LongCommandTracker`, `terminalNotificationService.ts`, notification store, `NotificationCenter`, system permissions and click targets | Check duplicate suppression, tmux exclusion, read and clear. Terminal notices target sessions, updates target settings. SFTP progress and Android background notices retain separate triggers |

## LINK-06

**Remote desktops**　[DESK-01 through DESK-03](./remote-desktop.md) · [LINK-03](#link-03)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Backend, authentication and connection | `ConnectionSettings`, `rdp-backend.ts`, factory, `RdpConnector`, `NativeRdpConnector`, `VncConnector`, Rust protocols and [msrdpax-host](../../../src-tauri/native/msrdpax-host/) | Compare capabilities, certificate handling, login rejection and retries for FreeRDP, Windows MsTscAx and VNC. A saved preference can differ from the backend available on the platform |
| Frames, focus and resources | `BaseGraphicalConnector`, `BaseGraphicSessionView`, RDP/VNC views, `NativeRdpHostView`, resize coordination, quality scheduling, frame callbacks and FFI | Review first frame, incremental and full refresh, splits, masks, DPI, hiding, minimize, restore and teardown. Handle canvas and native windows separately. Budgets depend on backend support |
| Size and input | `rdp-resolution.ts`, fit-to-window action, actual remote size, pointer mapping, keyboard and mouse combinations, cursor and clipboard channels | Separate local scaling from remote resolution changes. Route input and clipboard only to the appropriate focused session. Preserve protocol-specific acknowledgments, timeouts and failures |

## LINK-07

**SFTP browsing and transfers**　[SFTP-01 through SFTP-03](./sftp.md) · [CORE-05](../../../SPEC_EN.md#shared-constraints)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Open, switch and navigate | Session tree, active SSH tab, `sftp-panel.ts`, sidebar layout, [SftpSidebar](../../../src/components/layout/SftpSidebar.tsx) and `sftp.rs` | Distinguish standalone connections and reuse. Check home directory, path bar, refresh, late results and target switches. Separate collapse, target changes, browser close and cancellation |
| Transfer, progress and interruption | File/directory selection, drag and drop, upload and download choices, `useSftpTransfer`, `sftp-transfer.ts`, notifications, `SftpConflictDialog` and [transfer backend](../../../src-tauri/src/protocol/sftp/) | Match progress, conflict responses, timeout and cancellation to the same transfer. Check concurrent entry points, current file, total progress, completion and cleanup |
| Replacement and file writes | `upload.rs`, `download.rs`, `transfer.rs`, path utilities and conflict copy | Check skip, overwrite, stop, recursion, links, permissions and changes at the destination. Uploads can leave partial writes. Downloads recheck before replacing with a temporary file |

## LINK-08

**AI profiles, chat and session control**　[AI-01 through AI-04](./ai.md) · [LINK-04](#link-04) · [LINK-05](#link-05)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Services and keys | `AiSettings`, `AiProfileSelect`, [ai.ts](../../../src/store/ai.ts), vault, sidebar registration and layout, `aiService.ts` | Check first profile, switching, blank key on edit, active/last profile deletion, key references and unavailable services. Profiles, keys and chat history have distinct lifetimes |
| Topics and streaming | `AiModule`, context option, message history, requests, rendering, stop, retry, regenerate, collapse and restart | Separate topic context from terminal contents. Collapse preserves tasks. Handle interrupted messages on restart and keep stale responses out of other topics |
| Code insertion | Markdown selection or whole block, `terminal-text-insertion.ts`, multiline confirmation, original target focus and paste path | Prevent misdelivery after focus change, target loss or cancellation. Preserve trailing newline handling and avoid implicit execution |
| Control and authorization | `AiTakeoverPanel`, [aiTakeoverService.ts](../../../src/services/aiTakeoverService.ts), `aiTerminalBridge.ts`, manual terminal input, SSH/tmux and session lifecycle | Check shell, permission mode, approval, stopping conditions and binding to the original connection and pane. Focus changes do not transfer authority. Stop sending after replacement, rejection or stop |

## LINK-09

**Configuration, migration, backup and sync**　[DATA-01 through DATA-03](./data.md#data-01) · [WORK-04](./workspace.md#work-04)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Add, remove or rename a field, or change a default | Types, store defaults, ranges and normalization, version and migration, persistence filters, `appStorage.ts`, readers, restart and reset | Use DATA-01 to establish runtime, local, JSON and Git scope. Distinguish missing, empty, `false`, zero, explicitly cleared and invalid values. Preserve existing user choices |
| Node, session or template format | `ssh-profiles.ts`, `local-terminal-migration.ts`, credential migration, pin/template conversion and [configImport.ts](../../../src/services/configImport.ts) | Check legacy protocols, IDs, parentage, pane ratios, ports, secret references and missing credentials. Review direct reads, legacy migration and external import |
| JSON backup, restore or clearing | `DataSettings`, export and parsing, unlock, confirmation, batched writes, rollback and writing the sync file after restore | Check missing categories, empty lists, corruption and write failures. Distinguish empty sessions from empty commands, clearing credentials from clearing data, and successful restore from a later sync failure |
| Git sync | `git-sync.ts`, [gitConfig.ts](../../../src/services/gitConfig.ts), `gitService.ts`, `git_sync.rs`, import validation and refresh | Check selecting a directory, writing the file, pushing and pulling with import separately. Allowlist and JSON scope differ. Distinguish repository changes, local write failures and disconnection after a successful refresh |

## LINK-10

**Trace the source state to its final appearance.** Give each state one presentation mapping. Under [UI-09](./frontend-design.md#ui-09), review default feedback in shared components, attributes rendered by native and third-party controls, parent and child styles and differences across entry points. Check combinations on entry, exit and cancellation. Visual changes present existing facts. Track missing business information and changes to events or availability separately.

**Settings, shared UI and localization**　[UI-01 through UI-10](./frontend-design.md) · [CORE-04 and CORE-05](../../../SPEC_EN.md#shared-constraints)

**Trace every basic interaction to its feedback.** Derive applicable states from the action when adding a feature, component or entry point. When changing a state or style, trace it back to every action using it. Apply [UI-09](./frontend-design.md#ui-09) to feedback and overlapping states without registering individual pages.

1. **Define the action.** Identify the actor, target, action and conditions for entering and leaving the state. Cover mouse, keyboard and touch paths, cancellation, interruption and recovery.
2. **Trace in both directions.** Follow theme tokens, shared classes, component variants and wrappers to callers and local overrides. Independently trace native controls, event handlers, business state and conditional rendering to find custom implementations. Check `aria-*`, `data-*`, pseudo-classes, parent and child selectors, conditional classes, inline styles, pseudo-elements and animations. Expand the terms as you discover naming conventions.
3. **Group by purpose.** Review complete visual feedback separately from layout under [UI-09](./frontend-design.md#ui-09). Compare triggers, feedback and exit conditions for equivalent actions, including extra pseudo-elements, markers, borders and shadows. Layout differences alone cannot justify a state style exception. Cite the owning clause and specific reason for each exception.
4. **Update the shared implementation.** Review themes, platforms, overlays and overlapping states. Check unrelated uses of shared tokens. Report shared coverage, independent overrides, intentional differences, layout impact and outstanding verification.

For every basic interaction, trace the state from its source to every presentation, including derived values, platforms, display modes, overflow menus and the prototype. Check feedback on entry, switching, cancellation, refresh, deletion and reopening. Include consumers that show no feedback. Report behavioral differences separately and preserve behavior during visual changes.

- For input focus, start with which field the user is editing. Check `:focus`, `:focus-visible`, `:focus-within`, `ring`, `outline` and local focus state. Compare standalone inputs with composite field boundaries, internal buttons and error messages to avoid duplicate or missing focus indicators.
- For selection, identify which object, view, mode or value remains chosen. Trace states such as `selected`, `active`, `current`, `checked`, `mode` and `value` to their consumers. For example, follow `activeTabId` to all tab presentations and switch menus. Distinguish the current choice from dragging, pressing and temporary highlighting.
- For the mouse drag cursor, apply [UI-09](./frontend-design.md#ui-09) across connection types in [LINK-01](#link-01), session tree rows and tabs in [LINK-02](#link-02), and the quick command bar and manager in [LINK-05](#link-05). Check input types, cross-region movement and cursor restoration after interruptions.
- Connection types, the quick command manager and bar, tree rows and tabs share drag feedback. Check grips, previews, placeholders, drop indicators and reduced motion together. Check row controls, keyboard sorting, touch scrolling, filtering and drafts in the manager. Check both bottom bar layouts and click-to-send. Distinguish before, after, folder and same-target tmux drops. Check tab groups, dragging out to split, cancellation and mobile restrictions.
- Check keyboard preview movement, shifting, settling and reduced motion together. The mobile key editor under [LINK-11](#link-11) shares grid previews and preserves the touch grip and remove action. Splits under [LINK-02](#link-02) and SFTP under [LINK-07](#link-07) share drop area hints. Check directions, narrow panes and native window overlap for splits. Check hit testing, exit and upload list handling for file drops.

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Settings pages and switches | `SettingsDialog`, `settings-dialog.ts`, individual pages, [settings.ts](../../../src/store/settings.ts), `settings-values.ts`, consumers and [LINK-09](#link-09) | Check desktop navigation, mobile directory, notification targets, defaults and reopening. Specify current session, next launch or single pane effects |
| Themes, fonts, icons and backgrounds | `App.tsx`, `index.css`, `tokens.css`, shared controls, shells, portals, `themes.ts`, `MoodButton` and terminal rendering | Compare light, desktop/mobile dark, custom and system changes. Check images, opacity, focus and reduced motion. Separate UI, terminal and remote pixels |
| Dialogs, menus, shortcuts and feedback | [ui](../../../src/components/ui/), `PendingDialogs`, `useDialogState`, queues and callers, keyboard, Android back, native masks, Toast and notification center | Check opening, queue order, outside clicks, cancellation, focus restoration and stale requests. Preserve owner rules for confirmation and recovery |
| Copy, locale and errors | [i18n](../../../src/i18n/), all callers, interpolation, accessible names, tooltips, error mapping, default root names, native resources, user guides and shortcuts | Renames and meaning changes require matching keys and translations with old keys removed. Check long strings, system locale and custom names. Preserve machine-readable error codes and user data |

**Behavior checks.** Trace each interaction through start, update, completion and interruption. Cover overlapping hover and focus, drag cancellation and lost capture, and avoiding accidental taps when opening touch menus. Check actions and permissions per platform when sharing layouts. Verify reordering and cross-region drops separately.

## LINK-11

**Mobile and platform differences**　[PLAT-01 and PLAT-02](./platform.md) · [UI-08](./frontend-design.md#ui-08)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Availability and navigation | `platform.ts`, `App.tsx`, [MobileAppShell](../../../src/components/layout/MobileAppShell.tsx), protocol types, session menus, settings directory, bottom navigation and [LINK-12](#link-12) | Review visible actions and backend support separately for desktop, Android and iOS. Check shortcuts, saved configuration and events even for hidden entries. Narrow desktop remains desktop |
| Keys, touch and keyboard | `mobile-terminal-keys.ts`, key bar and editor, settings normalization, `AndroidTerminalControls`, selection, scrolling, `mobile-shell.css` and native window | Align key definitions, ordering, saving, hold, repeat and slide-out targets. Check Android landscape and IME, iOS visible viewport, safe areas and focus |
| File selection and private keys | `CredentialSettings`, SSH form and login prompt, [privateKeyFile.ts](../../../src/services/connection/privateKeyFile.ts), `sshLogin.ts` and platform file permissions | Distinguish desktop paths, mobile key contents, Android `content://` and iOS scoped access. Check cancellation, read failure, reopening and encrypted storage |
| Back, background and notifications | `android-back.ts`, `useAndroidBackHandler`, `useAndroidSshBackground`, `android_ssh_background.rs`, [Android plugins and foreground service](../../../src-tauri/gen/android/app/src/main/java/com/lazyterm/), manifest and permissions | Check back priority, service counts, turning the switch off, disconnection and recovery notices and return to home. The service, retries and remote tmux work independently |

## LINK-12

Under [CORE-07](../../../SPEC_EN.md#core-07), [prototype rules](../process/prototype.md) and [PROTO-01 to 07](./prototype.md), review product demonstrations and candidate interactions in the same Prototype. Record scope, isolation, unaffected production entry points and gaps requiring real environments. Recheck shared UI and independent implementations at delivery.

**IPC, native dependencies and Prototype**　[CORE-02 and CORE-03](../../../SPEC_EN.md#shared-constraints) · [PLAT-01](./platform.md#plat-01) · [Development workflow](../developer/development-workflow.md)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Application identifier or data directory | Tauri configuration, [startup](../../../src-tauri/src/lib.rs), WebView user data, [local configuration](./data.md#data-01) and update cache | Check desktop Dev and installed app directory separation under PLAT-01. Check Prototype, mobile and release package identifiers separately |
| Tauri command, event, channel or error | TS types, Connector/Service, [tauri.ts](../../../src/services/tauri.ts), Rust arguments, `types.rs`, `protocol/mod.rs`, [lib.rs](../../../src-tauri/src/lib.rs), [capabilities](../../../src-tauri/capabilities/), logs and error mappings on both sides | Check names, optional fields, binary formats, ordering, listener registration/removal, session isolation, cancellation and cleanup. Check registration and permissions by platform. Avoid expanding permissions on platforms that do not use the capability |
| Error codes and diagnostics | Rust `error.rs` and `logging.rs`, frontend `logger.ts`, `errorUtils.ts`, `connectionErrors.ts`, [connectionErrorService.ts](../../../src/services/connectionErrorService.ts), status messages and troubleshooting | Follow error classes through retry policy, user feedback and technical details. Translations preserve classification. Keep sensitive data out of logs and error details |
| Dependencies, native libraries, FFI and sidecars | `package.json`, `Cargo.toml`, matching lockfiles, `build.rs`, wrappers, native process protocol, platform Tauri configurations, [setup and packaging scripts](../../../scripts/), CI and [third-party notices](../../../THIRD_PARTY_NOTICES.md) | Distinguish Windows runtimes and sidecar, macOS dynamic libraries, Linux source dependencies and mobile conditional compilation. Check architecture, bundled files, runtime lookup, exit and licensing |
| Shared UI or service interfaces | Prototype entry and aliases in [vite.config.ts](../../../vite.config.ts), [src/prototype](../../../src/prototype/), `tauri.prototype.conf.json`, Rust `prototype` feature and [Prototype guide](../prototype.md) | Check alternate Connector, SFTP, storage, Git, plugin, notification and update paths. Preserve separate Prototype data and capabilities. Shared UI must not connect Prototype to real protocols or external services |
| Product demo workspace and settings | [PROTO-04](./prototype.md#proto-04), [session launch](../../../src/lib/session-launch.ts), [shell](../../../src/prototype/shell.ts), [simulated updates](../../../src/prototype/AboutSettings.tsx), [scenarios](../../../src/prototype/review/WorkspaceScenes.tsx) | Check development and distribution aliases. Preserve creation, Quick connect, editing and tree launch outcomes. All six session types use prototype connectors. Check the separate serial editor, OSC alerts, background picker and About page without real device, file or update access |
| Product demo operations and data | [PROTO-03/05](./prototype.md#proto-05), [environments](../../../src/prototype/environment.ts), [scenarios](../../../src/prototype/review/operations/Operations.tsx), [transfers](../../../src/prototype/transfers.ts) | Cross-check LINK-03/04/07/09/10 for cancelled logins, invalid routes, detachment, termination, concurrent conflicts, clearing and restore. Development and distribution use memory only. Reset drops old tasks. Regular apps must never load virtual Git or file services |
| Product demo remote sessions and AI | [PROTO-03/06](./prototype.md#proto-06), [connectors](../../../src/prototype/ConnectorFactory.ts), [canvas and devices](../../../src/prototype/remote/), [assistant](../../../src/prototype/assistant.ts), [scenarios](../../../src/prototype/review/remote/RemoteScenes.tsx) | Cross-check LINK-01 through 03, 05/06 and 08 through 10. Check first frames and reconnection, serial refresh and prefill, broadcast targets, conversation cancellation, insertion confirmation and binding of permissions. Keep native protocols, devices, external models and system commands inaccessible |
| Mobile & edge cases | [PROTO-03/07](./prototype.md#proto-07), [platforms and environments](../../../src/prototype/review/workspace.ts), [mobile viewport and scenarios](../../../src/prototype/review/edge/), [platform adapter](../../../src/prototype/review/device-platform.ts) | Cross-check LINK-01 through 05 and 07 through 11. Compare local and distributed prototypes across seven desktop environments, mobile filtering, drafts during resize, confirmed cleanup, concurrent prompts, retry and approval isolation and stopping live output. Regular apps exclude adapters. Verify native behavior separately |

## LINK-13

For changes to development rules, review [CORE-07](../../../SPEC_EN.md#core-07), [agent instructions](../../../AGENTS.md), [stages and templates](../process/README.md), development workflow, contributor guide, PR template and both language indexes. Align first edits, approval authority, tailoring, acceptance evidence and session recovery.

For the [app proxy](./platform.md#plat-03), check proxy management, device preferences, vault, manual and automatic checks, fallback manifests, native downloads, AI chat and takeover. Verify system and direct modes, overrides, corrupt preferences, long credentials, IPv6, Android system selection, vault unlock, proxy error classification, cancellation and timeout cleanup. SSH and Git remain independent.

Under [REL-01](./platform.md#rel-01), check partial responses, cancellation and installation after reopening About, file isolation and cleanup across instances, separate recovery for unreadable and damaged files, DMG verification and opening timeouts, APK parsing failures and checksums received during authorization. Under [PLAT-03](./platform.md#plat-03) and [AI-01](./ai.md#ai-01), check concurrent PAC lookups after cancellation, timeouts, late callbacks, background cookie persistence, slow readers and resource release on stream completion, abort and page reload in each proxy mode.

**Updates, releases, brand and documentation**　[REL-01 and REL-02](./platform.md#rel-01) · [Release process](../developer/release-process.md)

| Trigger | Review together | Differences and expected outcomes |
| --- | --- | --- |
| Update sources, comparison, download and install | `update-config.ts`, `updateService.ts`, `useUpdateNotification`, `AboutSettings`, notification targets, `updater.rs` and Android installer plugin | Check the GitHub API, fallback checksum manifest and Gitee page. Distinguish available updates, unconfirmed versions and failed downloads. Review architecture, asset names, progress, checksum availability and recovery. Keep automatic failures silent and manual feedback visible |
| Versions, artifacts or distribution | [update-version.js](../../../scripts/update-version.js), version files in REL-02, tag, [workflows](../../../.github/workflows/), package naming, signatures, checksums, provenance, release notes and downloads | Check asset names against updater selection. Separate official releases, iOS debug artifacts, source distribution, Gitee branch mirroring and release assets |
| Icons, name or identity | `AppLogo`, `ConnectionLogo`, `brand.css`, favicons, [icon assets](../../../src-tauri/icons/), installer and shortcuts, macOS and Android icons, About and README | Separate in-app marks from platform icons. A display name change does not automatically change package identity, storage, update URLs or signing identity |
| Feature, entry point or maintenance process | Both SPEC languages, both READMEs and documentation indexes, user guides, shortcuts, troubleshooting, architecture, development and release guides, contributor guide and PR template | Update affected instructions only. Preserve historical release records and link to the owning clause. Add new independent entry points here and in the appropriate indexes |

For the [SSH-05 Agent](./connections.md#ssh-05), use LINK-02 through LINK-05 to review background menus, IDs, account and route binding, reconnect, detach, exit, startup commands and redraw. Use LINK-09 through LINK-13 for snapshot isolation, desktop and Android entry points, translations, IPC, independent Agent version, V1 list compatibility, upgrade and downgrade notices, three embedded Linux binaries and archives, architecture detection, confirmation and replacement safeguards, the [guide](../developer/linux-agent.md), [proposal](../developer/ssh-session-collaboration.md), translations and indexes. Maintain it in this repository. Absence must leave ordinary SSH and tmux intact. Never deploy silently.

## Reporting example

**Suppose network port validation changes.** Edit [CONN-01](./connections.md#conn-01) first. Review create, quick connect and edit under LINK-01, launch from saved profiles and snapshots under LINK-02, actual connection arguments under LINK-03, JSON/Git import under LINK-09, errors under LINK-10 and mobile SSH under LINK-11. Rejected values must fail both submission and import. Saving an existing valid port must preserve it. Serial device names and local shells fall outside network port rules.

Group entry points covered by one implementation. Report **what changed, what stayed unchanged or was inapplicable and why, checks performed and outstanding manual checks**. This is an illustration of the review process. It makes no change to port rules and claims no runtime verification.
