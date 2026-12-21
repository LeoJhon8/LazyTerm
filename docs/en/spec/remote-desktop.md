# Remote desktops and visual quality

> [简体中文](../../spec/remote-desktop.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Connections](./connections.md) · [Workspaces](./workspace.md) · [Desktop impact](./change-impact.md#link-06)

[Backends and display](#desk-01) · [Clipboard and authentication](#desk-02) · [Quality budgets](#desk-03)

## DESK-01

**Backend and readiness.** RDP defaults to FreeRDP. Windows can select MsTscAx. Other desktops always resolve to FreeRDP. VNC uses LibVNCClient. All paths follow CONN-02 and CONN-03. Identity, listeners, backend resources, remote establishment and first frame are distinct milestones. A retained frame during recovery cannot establish connectivity.

| Path | Display and controls |
| --- | --- |
| FreeRDP | Composite binary region frames on Canvas with keyboard, mouse, key sequences, remote cursor, text clipboard and split panes |
| MsTscAx | A Windows sidecar hosts a native child window. Sync bounds, DPI, focus, visibility and dialog masks. Hide on tab switch or minimize and recompute on return |
| VNC | Canvas region updates with remote cursor, keyboard, mouse, text, key sequences, clipboard and refresh. Resizing depends on server support |

**Fit to window.** A connected RDP tab requests the target session's window dimensions. Local scaling can cover an unchanged remote resolution. Map input to actual remote coordinates.

## DESK-02

**Clipboard and authentication.** FreeRDP accepts remote clipboard text only in a visible pane with window and desktop input focus. Paste offers the text first, then sends the paste keys after remote format acknowledgment. Report rejection or timeout. VNC remote clipboard callbacks write text only for the focused session.

MsTscAx suppresses local native credential prompts. The Windows control still handles certificates. Recognized login rejection stops automatic retry. Edit credentials and retry updates the matching live connection and detaches the shared reference, leaving the saved profile and original shared credential intact. Pinned snapshot rules still apply.

## DESK-03

**Resource budgets.** Select the first matching row. Target FPS and JPEG caps are budgets for capable connectors. Results depend on the backend.

| Condition | Mode | Target FPS | JPEG cap | Pause visuals |
| --- | --- | ---: | ---: | --- |
| Document hidden | `suspended` | 1 | 25 | Yes |
| Pane hidden | `background` | 5 | 45 | No |
| Visible and focused | `interactive` | 60 | 85 | No |
| Visible without focus | `balanced` | 30 | 72 | No |

**Acceptance example**　Changing focus between two visible desktops swaps their interactive and balanced budgets. Switching tabs hides the previous native surface. Returning preserves the original session.

**Implementation**　[`rdp-backend.ts`](../../../src/lib/rdp-backend.ts) · [`RemoteDesktopViewClass.tsx`](../../../src/components/terminal/RemoteDesktopViewClass.tsx) · [`NativeRdpHostView.tsx`](../../../src/components/terminal/NativeRdpHostView.tsx) · [`VncViewClass.tsx`](../../../src/components/terminal/VncViewClass.tsx) · [`ConnectionReadinessBarrier.ts`](../../../src/services/connection/ConnectionReadinessBarrier.ts) · [`ConnectionQualityScheduler.ts`](../../../src/services/connection/ConnectionQualityScheduler.ts) · [`native_rdp.rs`](../../../src-tauri/src/protocol/native_rdp.rs)
