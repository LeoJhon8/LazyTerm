# Connection lifecycle and SSH

> [简体中文](../../spec/connections.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Workspaces](./workspace.md) · [Terminals](./terminal.md) · [Credentials](./data.md) · [Protocol impact](./change-impact.md#link-03) · [SSH impact](./change-impact.md#link-04)

[Protocols](#conn-01) · [State](#conn-02) · [Retries](#conn-03) · [Local exit](#conn-04) · [SSH login](#ssh-01) · [Trust](#ssh-02) · [tmux](#ssh-03) · [SSH proxies](#ssh-04) · [Linux Agent](#ssh-05)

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

**Background session.** tmux and LazyTerm Agent implement the same concept. Use “background session” and consistent create, resume, detach and end actions in the tree, background settings, tab and immersive tooltips, connection settings, status and errors. Identify the implementation for selection, disambiguation, installation, limitations or diagnostics. Background mode requires tmux or Agent. Both client and backend must prevent enabling it on plain SSH. SSH keepalives and the Android foreground service remain independent.

- On explicit refresh from a saved SSH profile, desktop and Android reuse a matching connection or authenticate once under SSH-01, SSH-02 and SSH-04. Combine both lists. Keep available results if the other provider fails and distinguish failure from an empty list. Ordinary login never probes Agent. Preserve tmux-only support on iOS and exclude remote management from Prototype.
- Choose a provider on creation. The tree creates detached sessions. The tab reconnects and enters the new session. Agent accepts an optional name and assigns an ID, requiring a compatible installation with no silent deployment. Resume by target, provider and name or ID, focusing the existing pane if open. Matching names across providers remain independent. Both support lists, occupancy checks, local tags and confirmed termination. Agent detach preserves jobs until explicit termination or shell exit.
- **Acceptance.** Cover either or both providers available, identical names, detach, explicit end, stale responses and route changes. Verify tree selection, action feedback and tab status under [WORK-01](./workspace.md#work-01) and [UI-09](./frontend-design.md#ui-09).

**Rename (SSH-03, SSH-05).** The session tree context menu and the background mode resume list use one form to rename the remote session. Show the target and original session. Prefill the current name or leave it empty for an unnamed Agent. Trim whitespace and require 1–128 ASCII letters, digits, hyphens or underscores. Reject empty, unchanged or invalid input and prevent duplicate submission. Cancellation changes nothing. Allow correction or refresh after failure.

- Match the original account, host, route and provider. Resolve the exact tmux name to its remote ID and check the creation time when available before renaming by ID. Agent uses same-UID `rename <id> <name>`, reserving the new name before releasing the old one. Keep the original ID. Neither attached nor detached sessions require disconnection, takeover or recreation.
- After remote confirmation, update list order, selection, active connection and reservation, local tags, reconnect and pin bindings. Keep profiles, templates, other targets and the other provider unchanged. Never overwrite, retry automatically or claim success on a conflict, stale instance, unsupported host, route change or uncertain result.
- **Acceptance.** Name an unnamed Agent and rename attached and detached sessions for both providers. Verify tasks and tags survive refresh and resume and end address the original instance. Cover cancellation, conflicts, concurrent connections and legacy hosts.

**tmux.** Session background mode and tmux persistence default to off when unspecified. Desktop and Android can request tmux persistence in SSH background mode. The iOS adaptation allows a separate request. The separate Android foreground service preference is covered in [PLAT-02](./platform.md#plat-02).

The session tree can list, create, attach to and end remote tmux sessions by SSH target. Management and attachment require the same SSH user. Attach-only cannot create a missing target. Two tabs cannot claim the same remote session. Leave other attached clients alone by default. Report missing remote tmux.

Skip the SSH startup command when restoring an existing tmux session. Disabling background mode leaves an active tmux session and its remote work running. Ending remote tmux requires confirmation, terminates its programs and disconnects attached clients without automatic reconnect. On `tmux-ended`, disable background mode and tmux recovery for the tab. Manual reconnect opens ordinary SSH.

**Design boundary (SSH-03).** Selecting tmux in background settings for an ordinary SSH session enters the target after reconnection. The original shell and running programs do not move with it. If attach-only fails, a new session cannot stand in for the original. The [SSH sharing, collaboration and handoff proposal](../developer/ssh-session-collaboration.md) explores future work and leaves the defaults, attachment permissions and failure handling in this clause unchanged.

## SSH-04

**Per-connection SSH proxies.** Manage named proxies in desktop and mobile settings. Create, quick connect and edit offer direct access, saved proxies and proxy creation. An omitted selection, including legacy data, means direct. Explicit saves create reusable profiles. Edits affect subsequent connections only. Confirm deletion and keep references and credentials. Report broken references and require a new selection. Never silently connect directly.

- SOCKS5 (default 1080) and HTTP CONNECT (default 8080) require a host and a CONN-01 port. Use anonymous access or a shared vault credential with username and password for username/password or Basic authentication respectively. Warn that the proxy link is unencrypted and requires a trusted network. Let the proxy resolve target names.
- A single SSH jump references a saved direct SSH node. Apply SSH-01 and SSH-02 separately to both hosts. Prompt for missing passwords and stop on cancellation. Only forward TCP to the target. Skip startup commands and tmux on the jump. Reject missing nodes, loops and multiple hops.
- Apply the selection to terminals, automatic and manual reconnects, pins, templates, tmux management and attachment, and standalone SFTP. Reuse active SSH without another login and use the configured route on fallback. For proxied standalone SFTP, prompt for a missing target password per SSH-01. Separate tmux caches, tags and occupancy checks by proxy. SSH selection is independent of other protocols and the [app proxy](./platform.md#plat-03).
- Include negotiation in the transport deadline. Distinguish proxy reachability, authentication, jump trust, forwarding and target SSH failures. Follow CONN-03. Never bypass a failed proxy or log secrets.

**Route and recovery.** In addition to the proxy ID, distinguish routes by protocol, actual proxy host, port and proxy username. Use the referenced direct host, port and login user for a jump. Renames preserve identity. Never include passwords or keys. Live connections retain their actual route. The tree and new operations resolve current settings. Scope tmux lists, tags, reservations, attachments and termination to the same route. Never use stale caches or connections for changed or invalid routes. Do not automatically carry tmux recovery or temporary logins across routes. See SFTP-01. Host trust remains governed by SSH-02.

**Timeouts and failures.** The jump handshake, authentication, forwarding and target handshake share the remaining SSH-01 readiness budget. Disconnections, network errors and timeouts during jump authentication are retryable under CONN-03. Rejections and invalid keys are terminal. SOCKS5 usernames and passwords each require 1–255 UTF-8 bytes. HTTP Basic usernames cannot contain a colon. Check available credentials in both proxy editors, all three SSH forms and before connecting. Report the specific limit without revealing secrets and block invalid submissions or connections.

**Acceptance**　After changing a proxy from A to B, tmux operations on an identically named private target must never use A. Renaming alone preserves reuse. Reconnect, browse files and refresh tmux independently for a private name through the same jump. After proxy deletion a fresh connection fails even if direct access is possible.

## SSH-05

**Linux Agent.** Maintain `agent/` in LazyTerm for remote Linux x86_64, ARM64 and hard-float ARMv7. Use a preinstalled `lazyterm-agent` or explicitly install the embedded version without a gateway, tmux, system service, root or network port. Never install silently. Preserve ordinary SSH, SSH-03 and existing iOS paths.

- In an interactive terminal, `new [name]` creates a fresh ID, a dedicated PTY and an interactive shell for the current user, then attaches immediately. `list` lists visible instance IDs and optional names for this user. `attach <id>` only connects to an existing instance, verifies the peer user and allows one attachment at a time. Reject missing and unauthorized targets. Reject busy targets by default.
- **Names.** The tree and background mode allow an optional Agent name. Blank uses the generated ID. Accept 1–128 ASCII letters, digits, hyphens or underscores, case sensitive. Reject duplicates for the user and network namespace before launching a shell. Release on exit. Names are discoverable via abstract sockets and same-user control queries, without disk storage. They may appear in system socket lists. Avoid sensitive names.
- Lists, tabs and resume actions show the name and ID. Resume only by the original ID, never by name or automatic creation. Preserve unnamed lists and attachments on previous Agents. If an older binary rejects named creation, suggest an update without retrying.
- Relay terminal data both ways and propagate size changes. Ctrl+] or SSH loss detaches the frontend. Keep a bounded screen and up to 500 scrollback rows in host memory only. Restore display state without replaying raw commands, clipboard writes or notifications. Reattachment preserves processes and working directory and requests a redraw. Shell exit releases the session. Host reboot or OS user-process cleanup prevents recovery.
- **Acceptance.** Reattach by ID from a new SSH terminal under the same account and observe the original shell and task. By default reject a second attachment while busy, allow it after detach and invalidate the ID after shell exit. Only sessions started under the Agent are in scope. Existing ordinary SSH processes stay outside it.

**Background session management (SSH-05).** Desktop and Android share the tree, settings and tab menus under [SSH-03](#ssh-03). Support `new-detached [name]`, `list`, `attach <id>`, `rename <id> <name>` and `kill <id>`. Use a separate authenticated SSH channel or independent authentication per SSH-04. Restrict control to the same UID. Return the actual ID on creation. Submit once and skip client startup commands for detached creation. List name, ID, creation and activity times, window count (one PTY) and attachment count. Missing legacy metadata means unknown occupancy.

- Resume lists and attached tabs support local tags isolated by target, route, provider and ID. Reusing a name never transfers tags. Local caching and ordering stay out of backups and sync.
- Confirm identity, name, ID and disconnection risk before ending from either tree or tab. End only the original ID, close the PTY and foreground task, clear the matching recovery target and cache entry and stop automatic reconnect. Cancellation, failure, stale targets and unsupported hosts never cause fallback by name or false success. Preserve legacy attachment and detach. Suggest updates for missing capabilities without silent installation or recreation.
- **Management failures.** If the control channel is unavailable during termination or rename, check the original ID read-only over the same SSH connection. Distinguish an unlisted ID, a listed session without management metadata, and unavailable or inconclusive control. Missing metadata proves neither the host version nor termination. To end a legacy session, return to it or reattach by ID, exit foreground programs and run `exit` in the hosted shell. Replacing the file leaves running hosts unchanged. Provide separate guidance for rename and takeover without suggesting termination. Never resend the operation, auto-attach or inject input.
- **Acceptance.** Create without opening a tab. Confirm termination of attached or detached instances. Cancellation preserves jobs. Edit, save and reopen tags in connected tabs. Check isolation across same-name replacements, old hosts and invalid routes.

- **Takeover.** Both providers share the existing takeover switch, preserving saved values and defaulting off. Only explicit permission allows `attach <id> --takeover` to detach a different client. Keep the task and ID. Stop reconnect on the displaced client and isolate pending input. Prevent takeover across tabs in one app instance, including concurrent recovery.
- **Pins.** Only pinned tabs retain confirmed Agent IDs, names and targets locally. Recheck user and route. Never persist creation requests, secrets or remote output. Duplicates and templates do not inherit attachments.

**Client background mode.** On desktop and Android, open background settings from a connected SSH tab. Reuse an attached session. Otherwise default to LazyTerm Agent and allow switching to tmux. On open and provider changes, check only the selected provider. Probe Agent compatibility and list IDs on a separate channel of the authenticated connection. Selection does not authorize installation. Tree creation also defaults to Agent. iOS remains tmux-only. Disable submission until the selected provider is available. Offer retry or switching on failure. If a refresh removes the selected session, require a new selection and never silently create one. Cancellation, target changes and stale results must leave the current session alone.

**Agent version.** `lazyterm-agent --version` prints the program version. Keep `LAZYTERM_AGENT_V1` first in `--client list` and allow a subsequent `VERSION x.y.z` even for an empty list. Distinguish the protocol, installed executable and capabilities of running hosts. Missing or invalid versions are unknown and never block compatible sessions. Reuse the existing probe and compare three numeric components. Digest differences alone do not indicate an update. Manual installs and replacements verify the expected version. Never auto-update or restart old hosts.

**Install the embedded Agent.** When a user requests installation details in Agent settings, inspect the remote Linux architecture, home directory and target file over authenticated SSH without writing. Accept ARM64, hard-float ARMv7 or x86_64 only. Present the host, account, architecture, destination, checksum and replacement risk. No upload or write before explicit confirmation, after cancellation, on unsupported hosts or through an invalid connection.

- After confirmation, recheck the target and existing file over a separate channel on the same connection. Install only to `$HOME/.local/bin/lazyterm-agent` without sudo. Reject symlinks and nonregular targets. Verify SHA-256 and basic compatibility in a temporary file before atomic installation. Preserve the previous file on validation failure. On timeout or disconnect report uncertainty, reprobe and never retry automatically.
- Prevent concurrent submissions. Refresh the session list on success without creating a session or reconnecting. Offer recovery and preserve ordinary SSH and tmux on failure. App updates never automatically replace remote files. Replacement leaves running tasks alive. See [REL-02](./platform.md#rel-02) and [UI-09](./frontend-design.md#ui-09).

- Reconnect on confirmed creation or recovery. Existing ordinary shells cannot migrate. Check the original user and SSH-04 route. Require a valid readiness response and matching ID. Request creation only once. Recovery attaches by ID and skips startup commands. Missing, busy without takeover permission, incompatible and uncertain creation outcomes must never cause replacement or takeover. Recover unexpected disconnects against the original ID per CONN-03.
- Menu detach and Ctrl+] stop automatic reconnection and retain the ID for manual recovery. Disabling background mode cancels future automatic attachment and leaves the Agent running. Explicit shell exit clears the target so manual reconnection opens ordinary SSH. Closing the tab leaves remote work available through background settings under the same account. Follow the pinned recovery rule for confirmed sessions.
- **Acceptance.** Distinguish multiple sessions on a host by ID. Never repeat startup commands on recovery. Allow reattachment from another tab after detach. Missing installations and conflicts show errors while ordinary SSH and tmux remain available. Check selection, pending, disabled, cancellation, error and recovery feedback per [UI-09](./frontend-design.md#ui-09).

**Implementation**　[`terminal.ts`](../../../src/types/terminal.ts) · [`tabs.ts`](../../../src/store/tabs.ts) · [`ConnectorFactory.ts`](../../../src/connectors/ConnectorFactory.ts) · [`ConnectionSupervisor.ts`](../../../src/services/connection/ConnectionSupervisor.ts) · [`connectionErrors.ts`](../../../src/services/connection/connectionErrors.ts) · [`SshConnector.ts`](../../../src/connectors/SshConnector.ts) · [`ssh.rs`](../../../src-tauri/src/protocol/ssh.rs) · [`ssh_auth.rs`](../../../src-tauri/src/protocol/ssh_auth.rs) · [`ssh_proxy.rs`](../../../src-tauri/src/protocol/ssh_proxy.rs) · [`ProxySettings.tsx`](../../../src/components/settings/ProxySettings.tsx) · [Confirmation](../../../src/components/layout/AgentInstallControl.tsx) · [Installation](../../../src-tauri/src/protocol/ssh/agent_install.rs) · [Agent](../../../agent/src/main.rs) · [Linux guide](../developer/linux-agent.md)
