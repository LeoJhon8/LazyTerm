# SSH session sharing, collaboration and handoff

> **Collaboration proposal · [Linux Agent integrated with SSH background mode](./linux-agent.md)**　[简体中文](../../developer/ssh-session-collaboration.md) · [Documentation](../README.md) · [Current architecture](./architecture.md) · [SSH-03](../spec/connections.md#ssh-03)
>
> This proposal records product goals and candidate designs. The [SPEC](../../../SPEC_EN.md) governs current behavior. Before each phase, agree on data policy, permissions and failure handling, then revise the relevant clauses in both languages.

[Scenario](#scenario) · [Capabilities](#modes) · [Client](#client) · [Gateway](#gateway) · [Agent](#agent) · [Handoff](#handoff) · [Risks and failures](#risk) · [Delivery plan](#plan) · [Open decisions](#decisions)

<a id="scenario"></a>
## 1. A handoff from QA to engineering

A tester uses Codex on a test host to investigate refund timeouts. An engineer needs to see the output preceding the failure, understand what has already been ruled out and possibly continue working in the same process. The tester may finish work before the engineer opens the invitation.

1. **Independent work.** The tester connects over the usual SSH route, including any configured proxy or jump host. Collaboration records stay on the client. No gateway configuration or sign-in is required. The gateway cannot discover this session. The host still applies its own shell, tmux and application logging policies.
2. **Initiation.** The tester selects the terminal, engineer and permissions, adds “Proxy timeouts ruled out. Please check the connection pool” and previews available history and the current screen. Only after confirmation does the client send metadata, selected output history, a snapshot and subsequent events to the internal gateway.
3. **Joining.** The gateway publishes the invitation once it has verified the agreed data. The engineer signs in, accepts and sees the current screen in a new tab. Older output loads on demand. Participants receive authorized material through the gateway.
4. **Continuation.** Ordinary SSH requires the tester's computer to stay online. If the task started in tmux or under an Agent, the tester can shut down after the gateway confirms independent hosting. The engineer can accept later, investigate and hand the session back using the same process.

**Key acceptance question**　After the tester shuts down, can the engineer see the agreed history and continue the original task in its working directory? Verify history coverage, process continuity, an independent control channel and authorization separately. Restoring the display establishes only that screen data is available.

<a id="modes"></a>
## 2. Capabilities and responsibilities

| User action | What the recipient gets | Who keeps the connection alive | Can the initiator shut down? |
| --- | --- | --- | --- |
| View | Authorized history and live display | Initiating client | Stay online during sharing |
| Collaborate | View and request control, then type once authorized | Initiating client with gateway relay | Stay online even after granting control |
| Hand off | A hosted session and responsibility upon acceptance | Gateway with independent access to tmux or an Agent | Yes, after hosting confirmation. Acceptance can happen later |

| Remote mode | Prerequisite | Live viewing and collaboration | Independent handoff |
| --- | --- | --- | --- |
| Ordinary SSH | Current default | Available without new host components | Unavailable. Selecting persistence later cannot move existing processes |
| tmux | The host has tmux and the task started in the target session | Available | Gateway has its own approved SSH route and can attach to the original session under an authorized remote identity |
| Base Agent | Optional installation, task started in an Agent-managed pseudo-terminal (PTY) | Available | Gateway can reach the specified user's Agent session over independent SSH |
| Outbound Agent | Base Agent plus explicitly approved network capability | Available | Host can reach an approved gateway and open a session-scoped outbound channel during handoff |

These are target capabilities. tmux and the Agent are independent options. Collaboration does not require installing an Agent. Scope is one SSH terminal. Existing TCP connections, SSH transport state, private keys, SFTP channels, port forwards and whole workspaces stay outside the transfer. Standard SSH channels belong to the original connection. The gateway establishes a fresh path while the remote persistence layer keeps the process alive. See [RFC 4254 section 5](https://www.rfc-editor.org/rfc/rfc4254.html#section-5) and the [tmux manual](https://man.openbsd.org/tmux).

```text
Independent   QA client ── existing SSH route ── host
Live          Engineer ⇄ gateway ⇄ QA client ⇄ existing SSH route ⇄ host
Hosted        Engineer ⇄ gateway ⇄ independent SSH route ⇄ tmux / base Agent
Outbound      Engineer ⇄ gateway ←── host Agent opens a bidirectional channel
```

<a id="client"></a>
## 3. LazyTerm client

### 3.1 Current integration points

| Existing implementation | Proposed extension | Constraint |
| --- | --- | --- |
| [SSH backend](../../../src-tauri/src/protocol/ssh.rs) requests a PTY, selects a shell or tmux and decodes SSH output | Capture ordered events at output distribution and record applied terminal sizes | Initial playback covers decoded terminal output. It makes no promises about original SSH bytes |
| [SshConnector](../../../src/connectors/SshConnector.ts) delivers data to [TerminalViewClass](../../../src/components/terminal/TerminalViewClass.tsx) | Fan out from the existing path so the view, recorder and AI consume each event once | Avoid a second `onData` registration that replaces the first handler. Remounts and focus changes must preserve event identity |
| [ConnectionSupervisor](../../../src/services/connection/ConnectionSupervisor.ts) and [tabs.ts](../../../src/store/tabs.ts) track connection generations | Maintain collaboration state separately, binding the source to the local session and actual generation | Gateway loss must leave SSH running. A fresh connection cannot inherit old authorization |
| [Background mode](../../../src/components/layout/SshBackgroundModeControl.tsx) and [tmux management](../../../src-tauri/src/protocol/ssh/tmux.rs) | Determine eligibility from the actual attachment | A preference, installed binary or matching name alone cannot establish eligibility |

The default 10,000 lines of scrollback under [TERM-01](../spec/terminal.md#term-01) support viewing and search. Full-screen applications redraw and switch buffers. The current display cannot recover discarded output. Command history, terminal scrollback, event recording and Codex conversation storage have separate lifecycles.

### 3.2 Local recording and disclosure

Start with a bounded memory buffer segmented by size and time. Section 9 leaves defaults, encrypted disk storage and limits open. If recording was disabled, show the actual available range. When recording or compression falls behind, prioritize local interaction, mark the gap and create a fresh snapshot.

| Content | Capture | Sharing |
| --- | --- | --- |
| Output | Increasing `seq` per source generation, terminal escape sequences and relative time | Upload the confirmed contiguous range, indicating earliest available position, truncation and gaps |
| Size and snapshots | Order resizes alongside output. Include the last applied sequence, dimensions, cells, styles, cursor, normal and alternate screens and required modes | Wait for the renderer to process the boundary. If state is incomplete, replay from an earlier complete checkpoint or flag limitations |
| Input and identity | Relay required live input without adding keystrokes to history | Exclude credential fields, private keys, vault contents, full SSH profiles, local assistant chats and Codex login files. Echoed output may still contain secrets |

**Apply scope to snapshots too.** Older scrollback, alternate-screen contents or titles may survive trimming. Construct a separate publishable snapshot that excludes unselected data. If reliable separation is impossible, offer a reviewed static text excerpt or cancellation. Do not retain excluded material in a raw event bundle. A static excerpt cannot reproduce full-screen interaction.

### 3.3 User flow

- **Initiator.** Open the action from an SSH tab or split pane. Identify the pane, gateway, recipient, rights, history range, note, expiration and shutdown conditions. Send terminal content only after confirmation. Cancellation stops incremental uploads and clears staging.
- **Recipient.** Accept or decline in the gateway inbox. Invitations contain minimal metadata. Open an isolated shared view after acceptance. It provides no local SSH profile, SFTP access, credential copying or original assistant permissions.
- **In session.** Show the operator, viewers and active source. Support requests, grants, revocation and ending a share. Browsing history preserves focus. Only the operator resizes the remote PTY. Viewers scale locally. Distinguish syncing, stay online, hosting status unknown, hosted and safe to shut down, and recipient accepted.
- **Close and restore.** Distinguish leaving a view, closing the source tab, ending sharing, releasing hosting and terminating remote work. Explain the impact of closing ordinary SSH. Pins, templates and restore snapshots exclude collaboration tokens. Restarting must never republish a session.
- **Platforms.** Start with desktop SSH. Evaluate mobile suspension, network switching and touch input separately. Keep Prototype isolated. Follow [UI-09](../spec/frontend-design.md#ui-09) for disabled reasons, busy states, cancellation and focus.

<a id="gateway"></a>
## 4. Internal gateway

### 4.1 Service boundaries

Start with a self-hosted single instance. Candidates include Rust, Axum, HTTPS for control, WSS for bidirectional events, SQLite for metadata and chunked file storage. Evaluate PostgreSQL, shared object storage and distributed control arbitration if multiple instances become necessary. LazyTerm remains usable without a reachable gateway.

| Responsibility | State | Limits |
| --- | --- | --- |
| Identity and invitations | Organization, membership, inviter, named recipient, expiry and acceptance | Allow future LDAP/OIDC integration. Reauthorize joins, downloads, recovery and permission changes |
| Directory | `shareId`, initiator, owner, participants, source type and hosting status | Local `sessionId` stays local. Generate a separate sharing identifier and require independent credentials |
| History | Approved range, snapshot version, chunk sequence, checksum, contiguous acknowledgment and expiration | Isolate organizations, limit chunk size, decompressed bytes and per-session storage, deny downloads before publication |
| Live transport | `sourceEpoch`, subscriber offsets, operator and `controlEpoch` | Accept live events from one active source and input from one operator |
| Hosting and audit | Handoff request ID, phase, last confirmation, grants, revocations and cleanup outcomes | Keep audit events separate from content. Exclude input, output, tokens and credentials from routine logs |

### 4.2 History and live synchronization

These message semantics are provisional. Negotiate protocol version, snapshot format, terminal capabilities and maximum chunk size. Incompatible formats block write access.

1. **Create.** After confirmation, create a staged share with a unique request ID. Return `shareId` and upload limits. Repeated requests return the existing operation's status.
2. **Set a boundary.** For a snapshot at `seq=85000`, secure buffering from `85001` onward before asynchronously transferring approved history, resizes, the snapshot and live increments. Bulk transfer must leave the local terminal responsive.
3. **Receive.** Deduplicate by `shareId + sourceEpoch + seq`, validate chunks and acknowledge the highest continuous position. Resume missing ranges after interruptions. Conflicting data at the same offset stops publication and raises an error.
4. **Publish.** Verify the selected history and snapshot and catch up to a mutually agreed event position before distributing anything. Continuous output need not pause. If missing chunks have been evicted, reconfirm a shorter range or cancel.
5. **Join.** Load the snapshot, then apply only events from `85001`. Fetch earlier history separately on demand. Replay in an isolated view with terminal replies, clipboard changes, system notifications and automatic link opening disabled.
6. **Handle slow consumers and reconnects.** Bound each participant's queue. Lagging participants catch up from a fresh snapshot without slowing the source. Retransmit output when needed. Never automatically resend input whose execution is uncertain.

### 4.3 Ownership and input control

Owners manage invitations and handoffs. Operators have short-lived write access. Viewers can read. Audit events retain the original initiator. Giving an engineer the keyboard leaves ownership unchanged.

Stop old input and confirm that the source rejects the previous grant version before issuing a new one. Enforce rights at the gateway and the actual PTY writer. Cover typing, paste, mouse, resize, shortcuts, command history, broadcast input, terminal replies and AI input. Only the authoritative terminal sends necessary protocol responses, once. Suspend input while authority is expired or uncertain.

Single-writer control applies to LazyTerm-managed channels. Independent logins to the same account, external tmux clients and running programs may still act. Require host-side isolation for strict exclusivity and reject handoff where it cannot be enforced.

<a id="agent"></a>
## 5. Optional LazyTerm Agent

### 5.1 Minimum deployment

See [SSH-05](../spec/connections.md#ssh-05) for the first phase. The Linux Agent manages a PTY, interactive shell, terminal data, sizing and exit for each explicitly created session. Each instance uses a random ID. Both ends verify OS user identity over an abstract Unix socket. Only one attachment is allowed. Cross-user collaboration will require authorization beyond the current OS account boundary.

- **Base component.** No TCP listener, gateway calls, root requirement or system service. Parse output while detached and keep the screen and up to 500 scrollback lines in host memory. Request a redraw upon reattachment. Add sequence numbers and bounded replay when implementing hosted handoff.
- **Outbound component.** Build and enable separately. Verify the enterprise-approved gateway's identity. Only after explicit handoff, open a channel with short-lived, single-use authorization bound to the organization, target instance and request. Reauthenticate on reconnect. Scope the management interface to one PTY, excluding enumeration of other sessions, new shells and arbitrary file reads. Evaluate the existing shell's OS permissions separately.
- **Exit policy.** Distinguish client detach, shell exit, administrator revocation and host reboot. Keep tasks alive on detach, report shell exit and release its resources. Allow the Agent to exit after its final session and pending operation finish. Hosts that reap user processes at logout cannot promise offline hosting.

### 5.2 Establishing trust

Manage Agent source, dependencies, reviews and documentation in the LazyTerm repository. [agent/](../../../agent/) can compile separately. Coordinate versions and releases within LazyTerm without a separate project or release process. Manual packaging, user installation and enterprise predeployment are supported. Desktop and Android check Agent compatibility by default when opening the background mode picker. Ordinary SSH login skips detection. [Bundled installation](./linux-agent.md) detects the architecture and displays the account, path, hashes and replacement risk before confirmation. The existing SSH connection handles transfer and verification. Active tasks continue. Never deploy silently during SSH login, invitation open or tmux failure.

Allow existing tasks to finish on the old version during upgrades. Show the impact of removal and allow cancellation without terminating tasks by default. Failed verification, incompatibility or a policy ban disables the affected capability while leaving ordinary SSH and available tmux actions intact.

<a id="handoff"></a>
## 6. Committing independent handoff

**Track three outcomes separately.** History publication, gateway hosting and recipient acceptance can finish at different times. The proposed flow allows hosting before acceptance. The original owner manages the pending invitation. Nobody receives automatic input rights while waiting.

| Phase | Action | Safe to shut down? |
| --- | --- | --- |
| Prepare | Check recipient, history range and target instance. Upload as in section 4. Keep the original connection | No |
| Establish independent access | Gateway verifies the target and permissions, connects with input blocked and checks the original instance and usable display | No |
| Switch | Suspend input, drain confirmed output and record the old source's last sequence. Retain the original connection with writes disabled. Grant the gateway a new source generation | No |
| Confirm hosting | Verify independence from the original computer, save a usable snapshot and authorization, disable the old write path, persist the committed result and acknowledge | Yes, once success is received. Detach only. Never terminate the remote task or automatically reclaim it |
| Claim | Named recipient reauthenticates and accepts. Atomically change ownership, grant authorized control and notify the initiator | The initiator can shut down before acceptance |

### 6.1 Source-specific requirements

**tmux.** Use an independently approved gateway SSH identity and route. Verify target host key, jump path, remote user, tmux server instance and session identity. Avoid dependencies on the tester's tunnels, temporary key agent or local forwarding. Preserve [SSH-03 and SSH-04](../spec/connections.md#ssh-03) rules for identity matching, attach-only, skipping startup commands and leaving existing clients attached. If occupancy rules prevent simultaneous attachment, define and approve a controlled transition before offering this path. Never force another client off to bypass the conflict.

Separate tmux clients may see different redraw sequences. Preserve old history, mark the source change and start the live display from an independent snapshot. Merging by timestamp cannot guarantee faithful playback of every redraw at the boundary. Stop if gapless recording is required but unavailable. Authorization must cover the actual accessible tmux session. Pane selection provides no access isolation.

**Agent.** Prefer continuous numbering within the same PTY instance. Confirm instance, last received position and control version over independent SSH or an approved outbound link. Once the Agent rejects the previous write grant, fill missing output. If gaps exceed the buffer, disclose them, refresh the snapshot and reconfirm coverage. Abort on instance change, reboot or task exit.

### 6.2 Interruption and recovery

- **Failure or cancellation before commit.** Revoke temporary grants, detach the candidate channel and clear unpublished data. Restore original input only after confirming that the gateway did not commit and that the original connection is still valid. Keep existing live collaboration within its previous permissions.
- **Lost commit acknowledgment.** Show an unknown hosting outcome and query the authoritative result using the original request ID. Avoid restoring input blindly, opening a duplicate share or saying shutdown is safe. Both ends pause writes when exclusive control is uncertain.
- **After commit.** On gateway restart, revalidate the original instance and authorization against durable state before granting control. Notify the original owner of declines, expiration or unclaimed work and support reinvitation or reclamation. Resolve task disposition before releasing hosting. Invitation expiry must leave the task alive. Reuse the handoff protocol for reclamation and subsequent transfers.

<a id="risk"></a>
## 7. Security, retention and exceptional conditions

**Effective privileges.** Shell input can expose the OS account's files, environment and authenticated tools. Gateway identity leaves the remote execution identity intact. Show that identity and scope before handoff and restrict privileged environments. Separate remote Codex CLI from LazyTerm's integrated AI takeover. When personal account or organizational policy precludes shared control, block write delegation. Share reviewed excerpts and let the engineer continue under their own identity. Prior AI authority cannot pass to participants. Resolve any active automated input before switching. See [AI-04](../spec/ai.md#ai-04).

**Data boundary.** The gateway is trusted to read terminal content. Assign deployment responsibility for transport and storage encryption, authorization and audit. Automated redaction can miss secrets. Explain exposure of history, the screen, notes and future output before sharing. Revocation blocks subsequent access but cannot recall what someone already saw or copied.

| Event | Proposed response |
| --- | --- |
| Gateway offline or quota exhausted during upload | Keep original SSH active and show the resume position. Remove unpublished chunks on cancellation or staging timeout |
| Initiator disconnects during live sharing | Stop input delivery and show the last update. Ordinary SSH cannot guarantee task survival. A new connection cannot automatically inherit sharing |
| Invitation expires or membership is revoked | Block affected subscriptions and history requests, disconnect live channels and withdraw control. Handle committed hosting separately |
| Target instance missing, host key changed or proxy invalid | Suspend access and identify the reason. Never recreate a namesake, bypass a proxy or silently change trust |
| End sharing | Stop collection and distribution for this share. Revoke invitations and grants. Purge content, snapshots and caches on the disclosed schedule. Retry and record cleanup failures |
| Terminate remote work | Confirm affected programs separately. Ending sharing, canceling invitations and clearing history must never trigger termination |

Set separate limits, access scopes, expiry and cleanup ownership for local records, staging, published content, audit metadata and backups. Audit invitations, acceptance, control grants, revocation and transfer with actor and time. These events cannot reconstruct every shell command. Exclude collaboration data from existing JSON backups, Git synchronization, workspace templates, routine diagnostics and crash reports.

<a id="plan"></a>
## 8. Phased delivery

Deliver the gateway-independent Agent first. Agree on each later phase's rules and update both SPEC languages. Use the following scenarios for manual acceptance during deployment.

| Phase | Deliverables and dependencies | Conditions for progression |
| --- | --- | --- |
| P1 Base Linux Agent | In-repository CLI. Create PTYs, list sessions, detach, reattach, propagate resizes and clean up on exit | Reattach to the original shell under the same account after SSH disconnect. Prevent a second client from taking over. No tmux or gateway required |
| P2 Client and local recording | Unified background session lists, creation, remote rename and resume, Agent naming, detach, takeover, confirmed termination, bounded screen history and pinned recovery by ID, packaging and confirmed installation for ARM64, hard-float ARMv7 and x86_64 are implemented. Local recording remains pending. Design local output, resizes, snapshots, preview and clearing across ordinary SSH, tmux and Agent | Support hosts without the Agent. Show accurate history coverage, isolate stale instance data and keep unshared sessions off the gateway |
| P3 Live collaboration | Requires P2. Deploy the gateway and deliver read-only invitations, history sync and live viewing before single-writer control | Support ordinary SSH, avoid duplicate events, block revoked input and keep local terminals usable during gateway failures |
| P4 Independent handoff | Requires P3. Connect the gateway to the Agent via independent SSH. Handle tmux attachment conflicts, commit and reclamation | After hosting confirmation QA shuts down and engineering later resumes the original task. Reject namesake replacements and avoid false success on cancellation or lost acknowledgments |
| P5 Outbound Agent | Requires P4 and enterprise egress approval. Deliver scoped outbound connections, identity binding, recovery, revocation and cross-device continuation | Gateway hosts the chosen instance without target SSH credentials. Reject unauthorized gateways, expired grants and other instances |

**Milestones.** P1 provides same-account continuity. P3 enables live collaboration between QA and engineering. P4 adds offline cross-user handoff. Evaluate mobile participation, AI summaries, issue links, full recording playback and high availability separately.

<a id="decisions"></a>
## 9. Decisions before implementation

| When | Open question | Suggested starting point |
| --- | --- | --- |
| Before P2 recording | Recording default, memory budget, retention across restarts and deletion | Begin with explicitly selected preinstalled components and session-lifetime records. Decide disk persistence separately |
| Before P3 | Enterprise identity, invitation scope, default history range, live content and audit retention | Named users in one organization, visible scope and deletion schedule at confirmation, read-only access first |
| Before P4 | Independent gateway authorization, concurrent attachment and responsibility for unclaimed tasks | Approved test environments with a fallback owner and expiration policy. Keep live mode only when authorization or occupancy remains unresolved |
| Before P5 | Enterprise approval and auditing of outbound access | Enable separately and allow deployments with the Agent disabled entirely |

**Impact review for implementation.** Trace actual consumers again under [CORE-06](../../../SPEC_EN.md#core-06) and the [impact checklist](../spec/change-impact.md). Review LINK-01 through LINK-04 for connection setup, launch and recovery, LINK-05 for terminal I/O, LINK-07 and LINK-08 for SFTP and AI isolation, and LINK-09 through LINK-13 for storage, UI, platforms, IPC and release. See [SSH-05](../spec/connections.md#ssh-05) for current integration. Gateway and cross-user handoff are outside it.
