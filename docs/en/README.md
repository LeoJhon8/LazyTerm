<h1 align="center"><img src="../../src-tauri/icons/LazyTerm.svg" width="40" height="40" align="middle" alt="">&nbsp;LazyTerm Documentation</h1>

<p align="center">
  <a href="../../README_EN.md">Project home</a> &nbsp;·&nbsp;
  <a href="#user-documentation">User guides</a> &nbsp;·&nbsp;
  <a href="../../SPEC_EN.md">Project SPEC</a> &nbsp;·&nbsp;
  <a href="#developer-documentation">Developers</a> &nbsp;·&nbsp;
  <a href="../README.md">简体中文</a>
</p>

Follow the [setup guide](./user/getting-started.md) to install LazyTerm and make your first connection. The [project home page](../../README_EN.md) covers features and build commands.

## User Documentation

| Document | Contents |
| --- | --- |
| [Getting started](./user/getting-started.md) | Obtaining the app, running from source, first use, and data boundaries |
| [Features](./user/features.md) | Protocols, [SSH proxies](./user/features.md#ssh-proxies), [app proxy](./user/features.md#app-proxy), workspaces, terminals, transfers, AI, and configuration sync |
| [Shortcuts](./user/shortcuts.md) | Global and terminal keyboard operations |
| [Troubleshooting](./user/troubleshooting.md) | Connections, credentials, SFTP, native dependencies, and development setup |

## Project SPEC

The [SPEC index](../../SPEC_EN.md) defines product rules. [CORE-07](../../SPEC_EN.md#core-07) distinguishes proposals from product clauses. Update the Chinese product SPEC and its English mirror before production implementation.

| Topic | Chapters |
| --- | --- |
| Change impact | [CORE-06 rules](../../SPEC_EN.md#core-06) · [Project change impact checklist](./spec/change-impact.md) · [Connection forms](./spec/change-impact.md#link-01) |
| UI | [Frontend design guidelines](./spec/frontend-design.md) · [Design acceptance scenarios](./spec/frontend-design.md#acceptance-scenarios) |
| Sessions | [Workspaces and layout](./spec/workspace.md) · [Connections and recovery](./spec/connections.md) |
| Interaction | [Character terminals](./spec/terminal.md) · [Remote desktops](./spec/remote-desktop.md) |
| Data | [File transfers](./spec/sftp.md) · [Credentials and sync](./spec/data.md) |
| Desktop prototype | [Demos, previews and isolation](./spec/prototype.md) · [Launch and usage](./prototype.md) |
| Other | [AI chat and session control](./spec/ai.md) · [Platforms and releases](./spec/platform.md) |

## Developer Documentation

| Document | Contents |
| --- | --- |
| [Architecture design](./developer/architecture.md) | Workspace/session models, connection orchestration, Tauri IPC, Rust backend, and persistence |
| [Linux Agent](./developer/linux-agent.md) | Background session listing and naming, CLI, bundled installation and ARM64, ARMv7 and x86_64 packaging under [SSH-05](./spec/connections.md#ssh-05) |
| [SSH sharing, collaboration and handoff (proposal)](./developer/ssh-session-collaboration.md) | Agent-first delivery plan, history, gateway and independent handoff |
| [Windows development setup](./developer/development-setup-windows.md) | Toolchains, native dependencies, environment variables, and setup scripts |
| [iOS development guide](../developer/ios.md) (Chinese) | Device and simulator builds, signing, and debugging |
| [Development process](./process/README.md) | [Lifecycle and reviews](./process/lifecycle.md) · [Requirements](./process/requirements.md) · [Prototype](./process/prototype.md) · [Development](./process/development.md) · [Manual acceptance](./process/acceptance.md) |
| Templates | [Requirement SPEC](./process/templates/SPEC.md) · [Prototype review](./process/templates/PROTOTYPE.md) · [Technical design](./process/templates/DESIGN.md) · [Acceptance record](./process/templates/ACCEPTANCE.md) |
| [Development workflow](./developer/development-workflow.md) | Daily commands, verification rules, protocol extensions, and bilingual documentation |
| [Release process](./developer/release-process.md) | Version synchronization, GitHub Release gates, one-way Gitee mirroring, checksums, and provenance |
| [RDP architecture](./developer/rdp-architecture.md) | FreeRDP, MsTscAx sidecar, connection state, and performance paths |
| [View modes](./developer/view-modes.md) | State and layout rules for `normal`, `focus`, and `immersive` |
| [Dependency license audit](./developer/dependency-license-audit.md) | Recorded npm, Cargo, and native-dependency license baseline |
| [Public release checklist](./developer/public-release-checklist.md) | Licensing, sensitive data, community settings, and release integrity |

## Maintenance Rules

- `docs/user/` and `docs/developer/` contain the Simplified Chinese source documentation.
- `docs/en/user/` and `docs/en/developer/` mirror the Chinese structure in English.
- Mirror product, development and process documentation and templates in English and update both indexes. Follow [requirements](./process/requirements.md) for internal records in `docs/requirements/`.
- Historical audits and release checklists must retain their actual execution dates. Translation or formatting work does not make an old audit current.
