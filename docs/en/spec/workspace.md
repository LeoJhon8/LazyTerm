# Workspaces, saved sessions and layout

> [简体中文](../../spec/workspace.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Frontend design](./frontend-design.md) · [Connections](./connections.md) · [Data](./data.md) · [Workspace impact](./change-impact.md#link-02)

[Entry points](#work-01) · [Reuse](#work-02) · [Focus and closing](#work-03) · [Restoration](#work-04) · [Layout and modes](#work-05)

## WORK-01

**Creating, editing and launching.** The session tree holds folders, saved configurations and workspace templates. New Connection saves a profile in the target folder. Editing updates its node. Quick Connect starts a session without adding a node. Copy, move and delete operate on saved nodes. Folder deletion includes descendants. Live connections have their own lifetime.

- The initial desktop order is local, SSH, RDP, VNC, Telnet and serial. On opening Quick Connect or New Connection, use the requested type if visible, otherwise the first visible type in the user's order. Mobile exposes SSH only.
- Reordering preserves the current form type. Keep the desktop dialog size stable when switching types. See CONN-01 for ports and VAULT-02 for saving passwords.
- **Review New Connection, Quick Connect and Edit together.** For shared fields of the same protocol, align meaning, relative order, validation, messages and mapping to connection parameters. Check defaults for new and quick connections. Prefill edits from saved data and preserve existing values when defaults change. Keep each submission outcome and the local shell shortcut distinct. See [LINK-01](./change-impact.md#link-01) for coverage and [UI-07](./frontend-design.md#ui-07) for layout.
- **Serial port selection.** New Connection, Quick Connect and Edit check the current device name when the initial list or a manual refresh returns. Fill in the first device only if the name is empty and the first entry is available. Preserve prefilled, typed or selected names even when absent from the list. Empty results and failed requests leave the name unchanged.
- Create a default root for an empty tree. Prevent root removal or movement. Language changes update built-in default root names and preserve custom names. Never move a folder into itself or a descendant.

**Session tree selection.** Saved sessions and background session children share persistent selection under [UI-09](./frontend-design.md#ui-09). On desktop, a single click selects a background session child and moving the pointer away preserves selection. Opening its context menu selects that child. Double-click to connect or focus an existing session under [SSH-03](./connections.md#ssh-03). Preserve direct connection on keyboard activation and Android tap.

- Identify a background session child by parent profile, SSH target, provider and name or ID. Selecting one clears saved node selection and the range anchor. Leave the parent unselected and exclude background session children from bulk connection and deletion. Preserve node multi-selection, sorting within a target and provider, and confirmation before ending. Renaming under [SSH-03](./connections.md#ssh-03) preserves selection, sort position and the pinned recovery target. Both use the same end action identifying the provider and instance.
- Choosing another item replaces selection. Empty space and outside clicks follow the saved node clearing rules. Menu and dialog interactions do not count as blank space. Retain the same child across sorting and refresh. Clear it when its parent disappears, its target changes or the child is removed. Keep selection out of persisted configuration.

**Submission acceptance.** RDP, VNC, Telnet and serial follow [UI-07](./frontend-design.md#ui-07). Clearing a required field while editing leaves the original node and credentials intact. Once input is valid, Enter and Save each update only that node. The same submission in New Connection only creates a profile. Quick Connect only launches a session.

New and quick connections share connection type ordering. Drag anywhere on an item to reorder it or click to select it. Preserve the current type and draft while sorting. Only commit the shared order on a valid drop. Cancellation leaves it unchanged. See [UI-09](./frontend-design.md#ui-09).

## WORK-02

**Launching and reuse.** Where reuse is allowed, replace the active tab's session only if it is unpinned and its only leaf holds a local terminal without interactive startup. Keep the pane and update the title. Otherwise open and activate a new tab. Launch multiple selected profiles in tree order. Only the first eligible session may reuse a tab.

## WORK-03

**Focus and closing.** Each tab has a workspace tree. A split stores direction, ratio and two children. Each leaf identifies a session. Single-target commands use the active tab's focused pane. Dropping a tab into another workspace moves the whole source tree. Changing ratios, maximizing, moving focus and adjusting pane font size preserve connections.

Closing a session releases its connection and scheduling resources. Tab bar confirmation for closing non-default workspaces is off by default. When enabled, ask before closing a group that includes any non-default tab. Cancellation keeps the whole group. The current title check ignores case and treats titles containing the default shell name or equal to `Terminal` or `终端` as default.

## WORK-04

**Across launches.** Reopening a workspace creates fresh connections from configuration. Never serialize processes, connection handles or scrollback.

| Object | Persistence and recovery | Boundary |
| --- | --- | --- |
| Ordinary tab | Current run only, no automatic restoration | Closing leaves saved profiles intact |
| Pinned tab | Ordered before ordinary tabs. Refresh its local snapshot on configuration or layout changes. Reopen each after vault unlock at startup | Single panes allowed. Keep an existing active tab or activate the first restored one. Unpinning ends automatic restoration |
| Workspace template | Explicitly save a split workspace in the session tree. Open it on demand in a new workspace | Capture session definitions, tree, ratios, focus and font overrides. The save dialog includes startup commands by default with an opt-out |

Pinning and templates follow VAULT-02. Open legacy snapshots with only a background flag and no tmux or Agent target as plain SSH without creating a background session. Pinned tabs also capture SSH background and tmux attachment settings and confirmed [SSH-05](./connections.md#ssh-05) Agent instances. For proxied attachments, save and verify the non-secret [SSH-04](./connections.md#ssh-04) route identity on restore. Resolve legacy snapshots without it from the saved configuration. Warn of unavailable credentials when opening a template. Roll back sessions, tree and tab created during a synchronous launch failure. Later connection failures follow CONN-03.

## WORK-05

**Desktop layout.** Tabs occupy the top and quick commands the bottom, initially enabled in bar mode. Sidebars can host sessions, history and AI. Sessions start on the left and history on the right. SFTP has a separate side preference. Collapsed or empty areas release their space. See [UI-06](./frontend-design.md#ui-06) for tab sizing, selection and split pane focus indicators.

| Mode | Visible areas | Switch |
| --- | --- | --- |
| `normal` | User layout | Startup and after the last session closes |
| `focus` | Title bar and configured top area, no sides or bottom | `Ctrl/Command + Shift + F` |
| `immersive` | Workspace fills the window with hover controls and no title bar or slots | `F11` |

The modes are exclusive. Under [UI-10](./frontend-design.md#ui-10), when the installed app, Dev and Prototype run together, only the focused workspace handles view shortcuts. When another application has focus, no LazyTerm window intercepts the keys. Holding a key switches modes once. Release and press the same shortcut again to return to normal or use the other to switch directly. Opening a sidebar module in focus mode returns to normal and expands it. Synchronize layout changes with native surfaces. Language, appearance and terminal colors initially follow the system. Background images and the mood button start off.

**Acceptance example**　Move SSH to the top and reopen Quick Connect. SSH is selected. Connecting from a pinned single local pane opens a new tab and preserves the pinned one. On restart the pinned tab waits for master-password unlock and ordinary tabs stay closed.

**Implementation**　[`connection-type-options.tsx`](../../../src/components/dialogs/connection-type-options.tsx) · [`SessionModule.tsx`](../../../src/components/modules/SessionModule.tsx) · [`session-launch.ts`](../../../src/lib/session-launch.ts) · [`panes.ts`](../../../src/store/panes.ts) · [`pinned-tabs.ts`](../../../src/lib/pinned-tabs.ts) · [`workspace-template.ts`](../../../src/lib/workspace-template.ts) · [`default-slot-config.ts`](../../../src/config/default-slot-config.ts) · [`useViewMode.ts`](../../../src/hooks/useViewMode.ts)
