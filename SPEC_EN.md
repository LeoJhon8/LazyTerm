# LazyTerm project SPEC

> [简体中文 (authoritative)](./SPEC.md) | **English** · [Documentation](./docs/en/README.md) · [Contributor rules](./AGENTS.md)

LazyTerm brings character terminals, remote desktops and file transfers into a desktop workspace. Mobile focuses on SSH. This index and its chapters define product behavior and frontend design. **Make the first edit in the relevant Chinese SPEC.** Follow [CORE-07](#core-07) to distinguish proposals from product clauses. Edit this index for shared rules, changes in scope, or navigation.

The initial baseline is `v26.122.1012` (`14fda3e`). The files on the current branch evolve with the code. Git records their history.

## Find the owning rule

Identify the capability, state or rule that changes. Follow [CORE-06](#core-06) to find its consumers in the current code, then use the table and [project change impact checklist](./docs/en/spec/change-impact.md) to catch omissions. One change can span several groups. A connection field can affect forms, credentials, connection setup and backups.

| Change | Chapter | Also check |
| --- | --- | --- |
| Themes, typography, icons, controls, dialogs, responsive layout and feedback | [UI · Frontend design](./docs/en/spec/frontend-design.md) | Feature behavior, workspace focus, touch, localization |
| Create, edit, Quick Connect, session tree, split panes, pinning, templates, layout | [WORK · Workspaces](./docs/en/spec/workspace.md) | Credentials, persistence, focus, native surfaces |
| Connection lifecycle, failures, recovery, local exits, SSH login, host keys, tmux | [CONN / SSH · Connections](./docs/en/spec/connections.md) | Terminals, desktops, AI bindings, mobile background operation |
| Remote Linux PTY hosting, detach and reattach | [SSH-05 · Base Agent](./docs/en/spec/connections.md#ssh-05) | Terminal, OS user isolation, native dependencies |
| Terminal I/O, history, quick commands, completion, search, notifications | [TERM · Terminals](./docs/en/spec/terminal.md) | Workspace focus, AI insertion, mobile keys |
| RDP backends, VNC, visual quality, clipboard, fit to window | [DESK · Remote desktops](./docs/en/spec/remote-desktop.md) | Connection state, layout, native resources |
| SSH file browsing, uploads, downloads, conflicts, cancellation, replacement | [SFTP · File transfers](./docs/en/spec/sftp.md) | SSH reuse, file writes, sidebar lifetime |
| Passwords, private keys, vault, storage, backup, clearing data, Git sync | [VAULT / DATA · Credentials and data](./docs/en/spec/data.md) | Forms, pinned tabs, templates, AI, migration |
| AI profiles, topics, insertion, session control and permissions | [AI · Assistant](./docs/en/spec/ai.md) | Credentials, terminals, connection replacement, tmux |
| Desktop prototype, product demos and requirement previews | [PROTO · Desktop prototype](./docs/en/spec/prototype.md) | Isolation, candidates, environments and scenarios |
| Platform support, Android, iOS, installers, updates and releases | [PLAT / REL · Platforms and distribution](./docs/en/spec/platform.md) | Entry points, backend capabilities, package selection, mirrors |

## From configuration to a session

Use these distinctions to identify the reach of a change.

| Object | Responsibility | Distinction |
| --- | --- | --- |
| Profiles and credentials | The tree holds configurations and the vault holds secrets, linked by `credentialId` | [Editing a profile](./docs/en/spec/workspace.md#work-01) and [changing a shared credential](./docs/en/spec/data.md#vault-02) affect different users of the credential |
| Tabs, workspaces and panes | One tree per tab with leaves pointing to sessions | [Focus](./docs/en/spec/workspace.md#work-03) directs ordinary input. [Session control](./docs/en/spec/ai.md#ai-04) stays bound to the original connection |
| Logical session and connection | `sessionId` identifies a session. A Connector represents one connection | [Recovery](./docs/en/spec/connections.md#conn-02) can replace the connection under the same session ID. [Restoring after restart](./docs/en/spec/workspace.md#work-04) uses a snapshot |
| Independent work | Transfers, chat and session control have their own progress and termination conditions | Hiding the [file manager](./docs/en/spec/sftp.md#sftp-01) or [assistant](./docs/en/spec/ai.md#ai-01) does not cancel work |

## CORE-07

**Manage changes by requirement.** The [development process](./docs/en/process/README.md) covers SPEC, prototype, development and testing. Trace the current implementation under [CORE-06](#core-06) before choosing the first Chinese SPEC edit for the stage. Read-only assessments leave files untouched. Recording status, approvals or acceptance evidence alone requires no product clause edits.

| Stage | Specification and limits |
| --- | --- |
| Requirements | Describe changes to the product baseline, exceptions, failure outcomes and acceptance criteria in the Chinese requirement SPEC. L1 may use the owning product clause directly. Proposals leave shipped behavior intact |
| Prototype review | After user approval of the requirement, review candidate interactions in the isolated Prototype against the requirement SPEC and current design rules. Distinguish simulated capabilities from real ones. Interaction changes require user approval of the prototype before production work |
| Development | Follow the sequence below. Update the Chinese product SPEC and its English mirror before production implementation. Record the reason for omitting an interactive prototype. Return unapproved design changes to the relevant stage |
| Testing and delivery | After development checks, the user confirms actual outcomes against the criteria. Keep coverage gaps visible. Blockers prevent completion. Archive after acceptance and integration into the product baseline. Release separately |

Keep the stage, relevant `LINK` IDs, scope of approvals and next action in the requirement record. The Chinese product SPEC on the main branch governs merged behavior. Resolve conflicts under the [stage rules](./docs/en/process/lifecycle.md). Preserve existing behavior and keep proposals separate from current commitments.

## Change sequence

This sequence applies to production work. For new requirements, select the process under [CORE-07](#core-07) first.

1. **Locate the rule.** Read [AGENTS.md](./AGENTS.md), this index and the affected clauses. Trace the proposed change through the implementation under [CORE-06](#core-06), then cross-check the guides. Identify platforms, entry points, defaults, data reads and writes, failures and recovery.
2. **Edit the specification first.** Update the owning clause in place with the intended behavior and observable acceptance criteria. Update related chapters and the English mirror before changing code, configuration, UI or release workflows. Define each rule once and cross-reference its ID. Add new chapters to this table and both documentation indexes.
3. **Implement the rule.** Keep callers, migrations, translation keys and both languages in sync. For design changes, reopen affected decisions under CORE-07 before resuming step 2. The README provides navigation, user guides describe usage, architecture covers implementation, and release notes describe one version.
4. **Review by clause.** Check success, cancellation, failures, recovery and legacy data against the diff. Report results under [CORE-06](#core-06) and the project verification rules. Deliver the SPEC and implementation together.

| Situation | First edit |
| --- | --- |
| New capability or requested behavior change | Define conditions, results and limits. Remove outdated commitments and references when retiring a feature |
| Defect | Clarify the trigger, counterexample or acceptance criterion before restoring the intended behavior. Avoid codifying the defect |
| Refactor, optimization, styling, copy or tooling | Clarify an invariant, compatibility boundary, implementation pointer or acceptance criterion. Avoid artificial requirements and version churn |
| Gap or disagreement | Reconcile confirmed requirements with observable behavior. Explain any unresolved design choice and its impact before seeking a decision. Preserve existing behavior meanwhile |

**Writing clauses**　Keep stable IDs such as `CONN-03`. Describe the actor, condition, action and outcome. Include defaults, exceptions, side effects and failure states where relevant. Give concrete acceptance examples and implementation pointers for ambiguous boundaries. Allocate new numbers without renumbering existing clauses or reusing retired IDs. Use the same IDs in both languages.

## Shared constraints

- **CORE-01　Product behavior.** Record requested behavior changes in the SPEC first. Preserve access, steps, defaults, automatic writes or deletions, recovery and trust policies without explicit authorization. The Chinese SPEC governs merged behavior. Align translations and outdated guides without silently redesigning the product.
- **CORE-02　State ownership.** Workspaces determine placement. `tabs.ts` owns live sessions and application connection state. Connectors and services isolate protocols and IPC. Rust owns live resources. Persist only permitted configuration. Exclude handles, subscriptions, Promises and Channels.
- **CORE-03　Cross-layer changes.** Define platforms, forms, session model, lifecycle, cleanup, failure and retry policy, views, credentials and storage for new protocols. Review arguments, registration, permissions, ordering and cleanup for new Tauri commands. Keep secrets out of ordinary configuration, logs and examples.
- **CORE-04　UI and language.** Follow the [frontend design guidelines](./docs/en/spec/frontend-design.md). For all basic interactions, share complete visual feedback for equivalent states under [UI-09](./docs/en/spec/frontend-design.md#ui-09) and manage layout separately. Review the applicable [acceptance scenarios](./docs/en/spec/frontend-design.md#acceptance-scenarios) for desktop and touch entry points. When copy changes name or meaning, update keys, all callers and every translation, then remove obsolete keys.
- **CORE-05　Pending dialogs.** [PendingDialogs](./src/components/dialogs/PendingDialogs.tsx) waits for vault initialization and an available modal slot. Prioritize vault unlock or errors, then SSH login, then desktop SFTP conflicts. Process each kind in queue order. Never preempt an active decision or carry a password or overwrite choice into the next request.

### CORE-06

**Coordinating changes across the project.** For additions, updates, fixes, refactors and removals, identify every entry point and downstream consumer of the affected capability.

1. **Trace what changes.** Describe the behavior, such as keeping the current choice visible when focus moves away. Find definitions, consumers, independent implementations and overrides in the current code. Trace components, data, events and platform branches in both directions through execution, failure, cancellation, cleanup and recovery. For basic interactions, follow [LINK-10](./docs/en/spec/change-impact.md#link-10) from the source of a state to every presentation. Use the [change impact checklist](./docs/en/spec/change-impact.md) to catch omissions. Its examples also apply to new forms and differently named implementations.
2. **Specify common behavior and differences first.** Choose the Chinese SPEC for the stage under [CORE-07](#core-07). State what must stay aligned and why particular entry points differ. Update the checklist when rules, scope or references change. New consumers of an existing rule need no individual registration. Update English mirrors before production implementation. Cite existing rules by ID.
3. **Update affected implementations.** Keep shared fields, validation, messages, interactions and data mappings consistent across applicable entry points. Prefer shared components, types and logic. Review independent initialization, prefill, submission and restoration paths. Preserve differences in intent, platform capabilities, authorization and storage. Follow CORE-01 for unresolved behavior conflicts.
4. **Report coverage.** Use owner and `LINK` IDs to identify updated entry points, unchanged or inapplicable paths and why, checks performed and remaining gaps. Group callers covered by one implementation. Reviewing a file does not require editing it.

**Example**　To change initial retry counts, first edit the initial connection row and acceptance criteria in [CONN-03](./docs/en/spec/connections.md#conn-03). Use [LINK-03](./docs/en/spec/change-impact.md#link-03) to check protocols, offline queuing and status indicators. State whether recovery after disconnection and local process exit handling are affected.

[Development workflow](./docs/en/developer/development-workflow.md) · [Architecture](./docs/en/developer/architecture.md) · [Contributing](./CONTRIBUTING.md)
