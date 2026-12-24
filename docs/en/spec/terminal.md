# Terminals, commands and notifications

> [简体中文](../../spec/terminal.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Workspaces](./workspace.md) · [AI](./ai.md) · [Platforms](./platform.md) · [Terminal impact](./change-impact.md#link-05)

[Input](#term-01) · [Commands and Enter](#term-02) · [Notifications](#term-03)

## TERM-01

**Input and display.** Local, SSH, Telnet and serial share xterm.js. Route output by session and preserve input and resize ordering for each connection. Keyboard input follows the active pane after a tab, mode or pane switch. Terminal paste normalizes CRLF and lone CR to LF for SSH and preserves the supplied text for other protocols.

- Initial font size is 14 with 10000 scrollback lines and a blinking bar cursor. Per-pane zoom preserves the global size. Transparent or image backgrounds need a compatible rendering path.
- Copy on select starts off. Right-click opens a menu unless quick copy/paste is selected. Search the current buffer with case, whole-word and regex options. Timeline and completion start off with no completion sources selected. History and quick commands are available sources.

**Agent recovery.** Restore bounded screen and scrollback under SSH-05. Use terminal scrollback and request full-screen redraw. Never replay user input or trigger old notifications.

## TERM-02

**Command targets and Enter.** Only connected character terminals accept commands. See WORK-03 for the focused target. Broadcast skips graphical and disconnected sessions.

| Entry point | Behavior |
| --- | --- |
| History | Ignore blank input, move exact duplicates to the front and keep 30 entries by default. Click to send with Enter. Confirm broadcast |
| Quick command bar | Respect user order in bar and panel modes. Follow [UI-09](./frontend-design.md#ui-09) for drag feedback. Valid moves update the manager. Cancelling or dropping in place preserves order. Dragging never sends a command. Click to write to the focused terminal or use the menu to broadcast. Convert embedded newlines to carriage returns without appending Enter |
| Quick command manager | Drag to reorder as described in [UI-09](./frontend-design.md#ui-09). When filtering, use the visible target to move the command in the complete order. Save and clear header sorting only after a valid move. Cancellation, missing targets and dropping in place leave the order untouched. Dragging preserves the edited command, draft and checked items and sends no command |
| AI code blocks | Use terminal paste. See AI-02 for target selection and multiline confirmation |

**Acceptance example**　Clicking a history entry with RDP focused must not send it to an adjacent SSH session. After focusing SSH, clicking a single-line quick command without a trailing newline inserts it without an extra submission.

## TERM-03

**SSH notifications.** Reliable notifications start enabled and apply only to SSH without active tmux persistence.

- For OSC 9, neutralize control characters, collapse whitespace, ignore empty messages and limit to 240 characters. Suppress a duplicate completion alert when a terminal program already notified during the command.
- Long commands require paired OSC 633 start and finish events. The threshold defaults to 3 minutes, adjustable from 1 to 120. Idle time cannot substitute for a start event.
- The notification center keeps the latest 80 items, newest first, with read and clear actions. Terminal notifications target their source session. System notifications depend on platform and permission. See PLAT-02 for Android connection alerts.

**Implementation**　[`TerminalViewClass.tsx`](../../../src/components/terminal/TerminalViewClass.tsx) · [`terminal-paste.ts`](../../../src/lib/terminal-paste.ts) · [`history.ts`](../../../src/store/history.ts) · [`HistoryModule.tsx`](../../../src/components/modules/HistoryModule.tsx) · [`QuickCmdBar.tsx`](../../../src/components/modules/QuickCmdBar.tsx) · [`LongCommandTracker.ts`](../../../src/components/terminal/LongCommandTracker.ts) · [`terminalNotificationService.ts`](../../../src/services/terminalNotificationService.ts) · [`notifications.ts`](../../../src/store/notifications.ts)
