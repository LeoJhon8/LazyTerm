# Connection lifecycle and SSH

> [简体中文](../../spec/connections.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Workspaces](./workspace.md) · [Terminals](./terminal.md) · [Credentials](./data.md) · [Protocol impact](./change-impact.md#link-03) · [SSH impact](./change-impact.md#link-04)

[Protocols](#conn-01) · [State](#conn-02) · [Retries](#conn-03) · [Local exit](#conn-04) · [SSH login](#ssh-01) · [Trust](#ssh-02) · [tmux](#ssh-03) · [SSH proxies](#ssh-04)

## CONN-01

**Protocol entry.** After platform filtering, `ConnectorFactory` selects the implementation. Ports must be integers from 1 through 65535. Creation defaults are SSH 22, RDP 3389, VNC 5900 and Telnet 23. Serial uses device, baud rate, data bits, parity, stop bits and flow control. Local terminals use shell, working directory, administrator option and startup command. SFTP runs as a separate file service without a terminal tab.

## CONN-02

**Connection state.** Each logical session has a `sessionId`. Register state, close and data listeners before starting a backend that can emit immediately. The Connector reports protocol events. The Supervisor processes them by `generation`. Views read `connectionStatus` in `tabs.ts`.

| Dimension | Meaning |
| --- | --- |
| `phase` | `idle`, `connecting`, `authenticating`, `connected`, `reconnecting`, `disconnected`, `failed`, `closing`. During recovery, transport and authentication still appear as reconnecting |
| `stage` | Preparation, credential input, resolution, transport, security, authentication, session setup, first data, steady state or closing |
| `health` | Unknown, healthy, degraded or stalled. First frame, cached pixels and native mounting do not determine the connection result |

Reconnecting replaces the Connector and keeps the logical session. Ignore stale events, timers and asynchronous results once a new generation takes over. Removal unregisters supervision and quality scheduling, drops queued work, releases listeners and closes backend resources. Present failures in the affected session with classification, stage, technical details and manual recovery.

## CONN-03

**Retry policy.** SSH, Telnet, serial, RDP and VNC automatically retry only `retryable` failures. Counts exclude the user-initiated attempt. Explicit cancellation or termination ends the cycle without consuming retries.

| Condition | Action |
| --- | --- |
| No successful connection yet | Up to 2 retries after 0.5 and 1 second |
| Previously connected | Up to 3 retries after 0.5, 1 and 2 seconds |
| First success | Reset initial retries immediately, making the full recovery allowance available |
| Short-lived recovery | Reset after 30 continuous stable seconds. Manual reconnect resets to the initial policy |
| Offline | Pause network-dependent retries and display a wait state. Resume online. Serial can proceed offline |
| Multiple eligible requests | Start in queue order at least 100 ms apart. Earlier prompts or timeouts do not hold a slot |
| Non-retryable or exhausted | Mark `terminal: true` and stop automatic scheduling. Allow manual reconnect after user intervention |

DNS failure, unreachable network, connection refusal or timeout, I/O timeout, remote closure and missing or removed devices are retryable by default. Authentication rejection, host key change, untrusted certificate, negotiation failure, busy device, invalid configuration, queue overflow, internal and unknown failures are not. Use the classified failure code.

**Acceptance example**　An SSH session first connects on its second retry. A subsequent outage still has three recovery attempts. A brief recovery cannot reset that count indefinitely. Closing a queued tab while offline prevents it from starting when connectivity returns.

## CONN-04

**Local exit.** After 5 seconds connected, ordinary local exits reset the counter and restart immediately. Earlier exits, including before creation returns, restart up to three times after 0.5, 1 and 2 seconds. Exhaustion or interactive startup preserves output for manual restart. Explicit closure does not restart the process.

## SSH-01

**Login.** If password mode still lacks a password after credential resolution, prompt for a stored credential, private key or password. Explicit blank submission tries passwordless authentication. Cancellation reports `authentication-cancelled` without automatic prompts. Automatic recovery may reuse a temporary selection only with the same host, port and username in password mode with a missing password. Manual reconnect discards the old Connector's temporary choice.

The SSH terminal backend has a 30-second default readiness deadline clamped to 1–120 seconds. Direct, SOCKS5 and HTTP CONNECT transport gets at most the smaller of that deadline and 6 seconds. Single-hop SSH shares the overall deadline per SSH-04. Authentication, including interactive authentication, and session setup share the remaining time. Frontend login input precedes this deadline. Ordinary SSH terminals default to a 60-second keepalive interval. Port 2222 omits keepalive parameters.

## SSH-02

**Host trust.** Accept a first-seen host and attempt to record its key. Warn on initial write failure. Reuse matching keys. Reject changes by default. Only attempt replacement when automatic updates are enabled. Reject verification errors or failed replacement. Mobile SSH terminals use app-private `known_hosts`. Reconnection follows the same checks.

## SSH-03

**tmux.** Session background mode and tmux persistence default to off when unspecified. Desktop and Android can request tmux persistence in SSH background mode. The iOS adaptation allows a separate request. The separate Android foreground service preference is covered in [PLAT-02](./platform.md#plat-02).

The session tree can list, create, attach to and end remote tmux sessions by SSH target. Management and attachment require the same SSH user. Attach-only cannot create a missing target. Two tabs cannot claim the same remote session. Leave other attached clients alone by default. Report missing remote tmux.

Skip the SSH startup command when restoring an existing tmux session. Disabling background mode leaves an active tmux session and its remote work running. Ending remote tmux requires confirmation, terminates its programs and disconnects attached clients without automatic reconnect. On `tmux-ended`, disable background mode and tmux recovery for the tab. Manual reconnect opens ordinary SSH.

## SSH-04

**Per-connection SSH proxies.** Manage named proxies in desktop and mobile settings. Create, quick connect and edit offer direct access, saved proxies and proxy creation. An omitted selection, including legacy data, means direct. Explicit saves create reusable profiles. Edits affect subsequent connections only. Confirm deletion and keep references and credentials. Report broken references and require a new selection. Never silently connect directly.

- SOCKS5 (default 1080) and HTTP CONNECT (default 8080) require a host and a CONN-01 port. Use anonymous access or a shared vault credential with username and password for username/password or Basic authentication respectively. Warn that the proxy link is unencrypted and requires a trusted network. Let the proxy resolve target names.
- A single SSH jump references a saved direct SSH node. Apply SSH-01 and SSH-02 separately to both hosts. Prompt for missing passwords and stop on cancellation. Only forward TCP to the target. Skip startup commands and tmux on the jump. Reject missing nodes, loops and multiple hops.
- Apply the selection to terminals, automatic and manual reconnects, pins, templates, tmux management and attachment, and standalone SFTP. Reuse active SSH without another login and use the configured route on fallback. For proxied standalone SFTP, prompt for a missing target password per SSH-01. Separate tmux caches, tags and occupancy checks by proxy. SSH selection is independent of other protocols and the [app proxy](./platform.md#plat-03).
- Include negotiation in the transport deadline. Distinguish proxy reachability, authentication, jump trust, forwarding and target SSH failures. Follow CONN-03. Never bypass a failed proxy or log secrets.

**Route and recovery.** In addition to the proxy ID, distinguish routes by protocol, actual proxy host, port and proxy username. Use the referenced direct host, port and login user for a jump. Renames preserve identity. Never include passwords or keys. Live connections retain their actual route. The tree and new operations resolve current settings. Scope tmux lists, tags, reservations, attachments and termination to the same route. Never use stale caches or connections for changed or invalid routes. Do not automatically carry tmux recovery or temporary logins across routes. See SFTP-01. Host trust remains governed by SSH-02.

**Timeouts and failures.** The jump handshake, authentication, forwarding and target handshake share the remaining SSH-01 readiness budget. Disconnections, network errors and timeouts during jump authentication are retryable under CONN-03. Rejections and invalid keys are terminal. SOCKS5 usernames and passwords each require 1–255 UTF-8 bytes. HTTP Basic usernames cannot contain a colon. Check available credentials in both proxy editors, all three SSH forms and before connecting. Report the specific limit without revealing secrets and block invalid submissions or connections.

**Acceptance**　After changing a proxy from A to B, tmux operations on an identically named private target must never use A. Renaming alone preserves reuse. Reconnect, browse files and refresh tmux independently for a private name through the same jump. After proxy deletion a fresh connection fails even if direct access is possible.

**Implementation**　[`terminal.ts`](../../../src/types/terminal.ts) · [`tabs.ts`](../../../src/store/tabs.ts) · [`ConnectorFactory.ts`](../../../src/connectors/ConnectorFactory.ts) · [`ConnectionSupervisor.ts`](../../../src/services/connection/ConnectionSupervisor.ts) · [`connectionErrors.ts`](../../../src/services/connection/connectionErrors.ts) · [`SshConnector.ts`](../../../src/connectors/SshConnector.ts) · [`ssh.rs`](../../../src-tauri/src/protocol/ssh.rs) · [`ssh_auth.rs`](../../../src-tauri/src/protocol/ssh_auth.rs) · [`ssh_proxy.rs`](../../../src-tauri/src/protocol/ssh_proxy.rs) · [`ProxySettings.tsx`](../../../src/components/settings/ProxySettings.tsx)
