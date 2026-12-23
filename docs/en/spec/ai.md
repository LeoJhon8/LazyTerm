# AI chat and session control

> [简体中文](../../spec/ai.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Terminals](./terminal.md) · [Connections](./connections.md) · [Credentials](./data.md) · [AI impact](./change-impact.md#link-08)

[Profiles and chat](#ai-01) · [Code insertion](#ai-02) · [Authorization](#ai-03) · [Stopping and isolation](#ai-04)

## AI-01

**Service profiles and chat.** Chat, regeneration and takeover model calls use the AI selection from [PLAT-03](./platform.md#plat-03). Desktop uses the active OpenAI-compatible service profile. Support streaming, stopping, regeneration and Markdown. Report failed requests without silently switching services.

- Enter a name, HTTP or HTTPS URL, model and API key in [AI settings](../../../src/components/settings/AiSettings.tsx). Saving requires an unlocked vault. Store the key in the vault and its reference in the profile. Leave the key field blank during editing to keep the saved key.
- For chat, regeneration and takeover, finish on the SSE line `data: [DONE]`. Keep prior content, release the response immediately and ignore subsequent data. An ordinary end of response also remains valid.
- The first profile becomes active. Removing the active profile selects the first remaining one. Removing the last profile removes the assistant from the sidebars. Keep chats and attempt to delete the associated key if no other AI profile references it.
- Start a new topic per question by default. Do not automatically collect terminal output, local files or web pages. Linked context includes only history from the current topic.
- Store messages and the current topic locally. Restart with context linking off and mark unfinished streams interrupted. Collapsing the assistant or switching panels preserves drafts, choices and scroll positions without stopping generation or session control.

## AI-02

**Code insertion.** Prefer the selection within an eligible code block, otherwise use the whole block. Strip trailing newlines and require a focused connected character terminal. If line breaks remain, preview the target and text and wait for confirmation before pasting to that original target. Never redirect on cancellation, missing target or missing handler. Insertion adds no Enter.

## AI-03

**Session control.** Permit only one run at a time. The user confirms a non-empty goal, session, shell and permission. Eligible targets are connected SSH sessions and local terminals without interactive startup. POSIX is the initial shell with PowerShell available. Check credentials, terminal state and shell readiness. The selected model service receives session title, goal, shell, terminal output and subsequent command results.

| Permission | Model-proposed commands |
| --- | --- |
| `confirm-all` | Wait for approval of each command |
| `read-only-auto` (default) | Automatically execute only actions marked read that match the selected shell's allowlist. Ask for the rest |
| `full-access` | Within the goal and bound session, run without per-command approval, including writes and destructive commands |

The first two modes allow 20 steps and 120 seconds per command. Full access omits those limits and stops after 6 consecutive failures or 3 identical rounds of a 1–4 command sequence with matching results. All modes reject malformed actions and stop on model request timeout or oversized response.

## AI-04

**Stopping and isolation.** Bind each run to the original session and Connector. Under tmux also bind the original pane and reject synchronized input or interactive programs. Changing workspace focus does not retarget control. Stop on connection replacement, disconnect, session closure, manual input, explicit stop or command rejection. Send no further commands. An already dispatched command may still be running.

**Acceptance example**　Collapsing the assistant during approval leaves the command waiting. If SSH disconnects and automatically reconnects, the old run cannot continue on the replacement connection even with the same tab title and session ID.

**Implementation**　[`ai.ts`](../../../src/store/ai.ts) · [`AiModule.tsx`](../../../src/components/modules/AiModule.tsx) · [`AiTakeoverPanel.tsx`](../../../src/components/ai/AiTakeoverPanel.tsx) · [`aiService.ts`](../../../src/services/aiService.ts) · [`aiTakeoverService.ts`](../../../src/services/aiTakeoverService.ts) · [`aiTerminalBridge.ts`](../../../src/services/aiTerminalBridge.ts)
