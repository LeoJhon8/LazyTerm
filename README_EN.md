<h1 align="center"><img src="./src-tauri/icons/LazyTerm.svg" width="64" height="64" align="middle" alt="">&nbsp; LazyTerm</h1>

<p align="center">Use terminals and remote desktops side by side on your computer, and connect over SSH on Android</p>

<p align="center">
  <a href="https://github.com/LeoJhon8/LazyTerm/releases"><img src="./docs/assets/readme/releases.svg" width="176" height="40" alt="Download LazyTerm from GitHub Releases"></a>
</p>

<p align="center">
  <a href="#current-build-targets">Platforms</a> &nbsp;·&nbsp;
  <a href="./docs/en/user/getting-started.md">Get started</a> &nbsp;·&nbsp;
  <a href="./docs/en/README.md">Docs</a> &nbsp;·&nbsp;
  <a href="./README.md">简体中文</a>
</p>

## Demo

<p align="center">
  <a name="drag-to-split-workspace"></a>
  <img src="./docs/assets/demo/split-workspace.gif" width="960" alt="Dragging a LazyTerm tab to create a split workspace">
</p>

<p align="center"><em>Drag a tab to split the workspace and view terminals side by side.</em></p>

<details>
  <summary><a name="terminal-and-quick-commands"></a><strong>Terminal and Quick Commands</strong></summary>

<p align="center">
  <img src="./docs/assets/demo/terminal-workflow.gif" width="960" alt="LazyTerm simulated terminal and quick commands demo">
</p>

</details>

<details>
  <summary><a name="automatic-reconnect"></a><strong>Automatic Reconnect</strong></summary>

<p align="center">
  <img src="./docs/assets/demo/automatic-reconnect.gif" width="960" alt="LazyTerm reconnects automatically after an interrupted connection demo">
</p>

</details>

> These recordings use the English UI. Run `npm run tauri:dev:prototype` to explore simulated sessions, virtual transfers, mobile SSH layouts, concurrent failures and dense workspaces in [LazyTerm Prototype](./docs/en/prototype.md). Sessions and files stay in memory.

## Current Build Targets

| Platform | Current build path | Supported scope |
| --- | --- | --- |
| **Android ARM64** | GitHub Actions produces a signed APK | Mobile SSH features |
| **Windows x64** | GitHub Actions produces NSIS / MSI artifacts; local builds are supported | Full desktop feature set; FreeRDP and MsTscAx |
| **macOS Apple Silicon** | GitHub Actions produces a DMG; local builds are supported | Full desktop feature set; FreeRDP |
| **Linux** | Build from source after installing Tauri and native-library dependencies | Full desktop feature set; FreeRDP |

Prebuilt artifacts, SHA-256 checksums and build provenance are published through [GitHub Releases](https://github.com/LeoJhon8/LazyTerm/releases). In-app updates compare available GitHub and Gitee installers and prefer GitHub for equal versions. See the [release process](./docs/en/developer/release-process.md).

### Android Support Scope

The stable Android application supports ARM64 devices running Android 7.0 (API 24) or later. Its application ID is `com.lazyterm`. The mobile experience currently focuses on SSH and includes:

- Password, private-key, and interactive SSH authentication, plus saved SSH profile management.
- Multiple terminal tabs, command history, quick commands, themes, and terminal font settings.
- Optional history/quick-command entries and a mobile terminal key bar for `Esc`, `Tab`, arrows, `Ctrl`, and related keys.
- SSH background continuity, status notifications, automatic reconnect, and in-app APK update download followed by the Android system installer.

Android does not currently include local shells, Telnet, serial, RDP, VNC, SFTP, desktop split panes/workspace templates, the AI assistant, or Git configuration sync. x86_64 APKs are used only for emulator debugging and are not published as release artifacts.

### iOS Support Status

SSH support for iPhone and iPad is in development. GitHub Actions can build unsigned device IPAs and simulator apps on request. No signed release is available yet. See the [iOS build and development guide](./docs/developer/ios.md) (Chinese).

## Highlights

LazyTerm is built with Tauri 2, React 19, TypeScript, and Rust. The desktop application brings local shells, SSH, RDP, VNC, serial, Telnet, and SFTP file transfers into one customizable, split-pane workspace. The Android application provides a focused, touch-friendly SSH experience for operations on the go.

It is designed for managing multiple hosts, mixing text terminals with remote desktops, and saving reusable connection and layout templates for different projects.

### Sessions and Layouts

- **One workspace for multiple protocols**: local terminals, SSH, Telnet, serial, RDP, and VNC share the same tab and pane model.
- **Recursive split panes and workspace templates**: create arbitrary horizontal or vertical layouts and save their sessions, ratios, focus, and font overrides.
- **Customizable application layout** — Arrange sessions, history and the AI assistant in the sidebars, with quick commands at the bottom.
- **Modern terminal UX**: xterm.js rendering with search, autocomplete, a command timeline, quick commands, command history, and font zoom.

### Remote Access and Transfers

- **[App proxy](./docs/en/user/features.md#app-proxy)** Choose SOCKS5, HTTP or direct access separately for updates and AI, or inherit the app default.
- **[SSH proxies](./docs/en/user/features.md#ssh-proxies)** Choose SOCKS5, HTTP CONNECT or one SSH jump host per connection. Reconnects, background sessions and desktop SFTP use the same selection.
- **[Background sessions](./docs/en/user/features.md#ssh-background-mode-and-background-sessions)** List, name, create and resume background sessions using tmux or LazyTerm Agent in the session tree.
- **[Linux Agent](./docs/en/developer/linux-agent.md)** Desktop and Android can install the bundled ARM64, hard-float ARMv7 or x86_64 executable over SSH with confirmation. Create, detach and resume remote shells.
- **Android SSH for physical devices**: supports ARM64 Android devices with SSH profiles, multiple terminal tabs, command history, quick commands, themes, mobile keys, background continuity, and in-app updates.
- **Two RDP paths**: FreeRDP renders into a WebView canvas, while Windows can optionally use the native MsTscAx host.
- **Full VNC interaction**: region updates, remote cursors, clipboard synchronization, text input, key sequences, and remote desktop resizing.
- **SFTP file transfers**: remote browsing in a collapsible side panel with persistent sessions, batch upload/download, progress reporting, and cancellation.
- **Adaptive graphics quality**: RDP/VNC frame rate and image quality respond to focus, pane visibility, and application visibility.

### Connections and Configuration

- **Connection resilience**: consistent stages and errors, plus backoff reconnects for recoverable SSH, Telnet, serial, RDP, and VNC failures.
- **Credential vault**: sensitive fields are encrypted with AES-GCM, with optional master-password protection; profiles store credential references.
- **AI assistant** — Stream chat through an OpenAI-compatible endpoint or authorize session control for SSH or a local terminal after confirming the goal and permissions.
- **Configuration sync and updates**: explicitly sync primary configuration to a Git repository and use built-in update checks, downloads, and installation.

## Protocol Support

| Capability | Frontend | Backend | Notes |
| --- | --- | --- | --- |
| Local shell | xterm.js terminal | portable-pty | Working directory, shell, elevated mode, and startup command |
| SSH | xterm.js terminal | russh | Password, private-key, and interactive authentication paths |
| Telnet | xterm.js terminal | Tokio TCP | Intended for compatible legacy devices and services |
| Serial | xterm.js terminal | serialport | Common baud rate, data bits, parity, stop bits, and flow control |
| RDP | Canvas / native child window | FreeRDP / MsTscAx | MsTscAx is available only on Windows |
| VNC | Canvas | LibVNCClient FFI | Input, cursor, clipboard, and quality-policy support |
| SFTP | File manager sidebar | russh-sftp | Upload, download, remote browsing, progress, and cancellation |

## Usage Overview

1. Create a connection from the welcome page, Quick Connect, or the session tree.
2. Place terminal, RDP, and VNC sessions in tabs and split panes.
3. Organize reusable connections in folders and save multi-pane layouts as workspace templates.
4. Choose upload or download from an SSH profile. SFTP opens in the right module panel by default and adds a title-bar icon.
5. Configure appearance, terminal behavior, layout slots, credentials, the AI assistant, and Git sync in Settings.
6. Use focus or immersive mode when you want fewer interface distractions.

## Common Shortcuts

| Shortcut | Action |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> | Search the current terminal buffer |
| <kbd>Ctrl</kbd> + <kbd>mouse wheel</kbd> | Change the current terminal font size |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> | Copy selected terminal text |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd> | Paste into the terminal |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | Toggle focus mode |
| <kbd>F11</kbd> | Toggle immersive mode |

See the [shortcut reference](./docs/en/user/shortcuts.md) for details.

## Documentation

The detailed documentation is available in English and Simplified Chinese.

| Document | Contents |
| --- | --- |
| [Documentation index](./docs/en/README.md) | All English user and developer documents |
| [Project SPEC](./SPEC_EN.md) | Product behavior, module boundaries and acceptance criteria. Update the relevant clause first |
| [Development process](./docs/en/process/README.md) | Requirements, prototype, development, manual acceptance and templates |
| [Change impact checklist](./docs/en/spec/change-impact.md) | Trace the affected capability, state or rule to its consumers, then check for omissions and intentional differences |
| [Frontend design guidelines](./docs/en/spec/frontend-design.md) | Themes, typography, components, desktop and mobile layouts, interaction states and acceptance scenarios |
| [Getting started](./docs/en/user/getting-started.md) | Environment, startup, and first use |
| [Features](./docs/en/user/features.md) | Protocol and workspace capabilities |
| [Troubleshooting](./docs/en/user/troubleshooting.md) | Connection, build, and native dependency issues |
| [Architecture design](./docs/en/developer/architecture.md) | State ownership, connection orchestration, IPC, and persistence |
| [Development workflow](./docs/en/developer/development-workflow.md) | Daily development and change guidelines |

## Quick Start

### Prerequisites

- Node.js 20+
- npm
- Rust 1.85+ stable toolchain
- [Platform prerequisites for Tauri 2](https://v2.tauri.app/start/prerequisites/)

Android development also requires JDK 17, Android SDK 36, Build Tools 36.1.0, NDK 25.1.8937393, and the corresponding Rust Android target.

For Windows development, you will typically also need:

- Microsoft Edge WebView2 Runtime
- Visual Studio 2022 C++ Build Tools and the Windows 10/11 SDK
- .NET SDK 8+ to build the MsTscAx sidecar
- FreeRDP and LibVNCClient development files

See the [Windows development setup](./docs/en/developer/development-setup-windows.md) for the full procedure.

On Debian or Ubuntu, install the base system packages first:

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libssl-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev
```

For graphical protocols on macOS:

```bash
brew install libvncserver freerdp
```

### Install and Run

```powershell
npm ci
npm run tauri:dev
```

To run only the frontend development server:

```powershell
npm run dev
```

### Build Installers

Build the native Windows RDP sidecar:

```powershell
npm run build:msrdpax-sidecar:release
```

Build the desktop application:

```powershell
npm run tauri:build
```

`tauri:build` runs `scripts/update-version.js` first to synchronize the version from the latest Git commit's UTC timestamp.

Build the Android x86_64 emulator debug APK:

```powershell
npm run tauri -- android build --target x86_64 --apk --debug
```

The Android ARM64 release APK is built by the release workflow with a stable signing key. Signing material is never committed to Git.

### Compile and Code Checks

```powershell
npm run lint
& .\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
cargo check --manifest-path .\src-tauri\Cargo.toml
```

## Architecture Overview

```text
React UI
  -> Zustand runtime and configuration stores
  -> Connection Supervisor / Readiness / Quality
  -> Protocol Connectors
  -> Tauri invoke / event / binary Channel
  -> Rust protocol backend
  -> PTY / SSH / FreeRDP / LibVNCClient / serialport / sidecar
```

- `tabs.ts` is the application-level source of truth for session connection state.
- Connectors isolate the UI from protocol backends and own frontend listeners and connection resources.
- `ConnectionSupervisor` manages generations, error classification, and automatic reconnects.
- RDP/VNC frames use Tauri binary channels; text terminals mainly use per-session events.
- The Rust backend owns the actual session handles, asynchronous tasks, FFI clients, and native sidecar.

See the full [architecture design](./docs/en/developer/architecture.md) and the dedicated [RDP architecture](./docs/en/developer/rdp-architecture.md).

## Project Layout

<details>
  <summary>View the frontend and native source directories</summary>

```text
src/
  components/             # Layout, session views, dialogs, modules, and base UI
  connectors/             # Local, SSH, RDP, VNC, serial, and Telnet connectors
  services/connection/    # Reconnects, readiness, quality policies, and error classification
  services/               # Tauri IPC and application services
  store/                  # Zustand runtime state and persistent configuration
  lib/                    # Workspace, credential, layout, and event domain logic
  hooks/                  # Terminal, view-mode, and dialog hooks
  types/                  # Session, IPC, and workspace-template types
  i18n/                   # Chinese and English UI strings

src-tauri/
  src/protocol/           # PTY, SSH, SFTP, RDP, VNC, serial, Telnet, Git, and updater
  src/state.rs            # Active backend session registries
  src/lib.rs              # Tauri plugins, managed state, and command registration
  native/msrdpax-host/    # Native Windows RDP sidecar
  native/freerdp-runtime/ # Windows FreeRDP runtime
  capabilities/           # Tauri permission configuration
```

</details>

## Data and Security Boundaries

- Pin a tab from its context menu to save its connection settings and pane layout and reconnect when the app restarts. Unpinned tabs close when the app exits.
- Settings, the session tree, workspace templates, quick commands, and other user configuration are stored in WebView localStorage.
- Git sync treats localStorage as the source of truth and reads or writes `lazy-term-config.json` in the repository root only when requested by the user.
- The credential vault stores an encrypted document; master-password mode derives its key with PBKDF2-SHA-256.
- Workspace templates and profiles use `credentialId` references and should not contain plaintext passwords, API keys, private-key contents, or private-key passphrases.
- The AI assistant API key is managed by the credential vault; AI configuration stores only the endpoint, model, and credential reference.

Common application data directories:

| Platform | Path |
| --- | --- |
| Windows | `%APPDATA%/LazyTerm/` |
| macOS | `~/Library/Application Support/LazyTerm/` |
| Linux | `~/.config/LazyTerm/` |

## Troubleshooting

### The local terminal cannot be created

Verify that the configured shell exists. On Windows, check `powershell.exe`, `pwsh.exe`, or the Git Bash path, then select the default shell again in Settings.

### SSH, Telnet, or remote desktop keeps reconnecting

Check the host, port, network, credentials, and remote service. LazyTerm automatically retries only failures classified as recoverable; authentication, certificate, or host-key failures generally require user action.

### RDP or VNC does not build on Windows

Follow the [Windows development setup](./docs/en/developer/development-setup-windows.md) to prepare FreeRDP, LibVNCClient, the C++ toolchain, and the optional .NET sidecar environment.

### SFTP cannot transfer files

Verify the SSH credentials, confirm that the remote SFTP subsystem is enabled, and check permissions for both the local and remote directories.

See [troubleshooting](./docs/en/user/troubleshooting.md) for more information.

## Contributing and Support

Issues, pull requests, and documentation improvements are welcome. Please read:

- [Contributing guide](./CONTRIBUTING.md)
- [Support policy](./SUPPORT.md)
- [Security policy](./SECURITY.md)

When reporting a problem, include the LazyTerm version, operating system, connection type, reproduction steps, and sanitized logs. Do not upload passwords, private keys, tokens, real server addresses, or terminal output containing personal information.

## License

LazyTerm is licensed under the [GNU General Public License v3.0 or later](./LICENSE). Distribution of modified versions or binaries must comply with the GPL and include the corresponding source code.

The default VNC build links LibVNCClient under GPL-2.0-or-later. See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for licensing details about third-party components, fonts, and bundled binaries.

Copyright (c) 2025-present LazyTerm Contributors

## Acknowledgements

LazyTerm builds on many excellent projects, especially [Tauri](https://tauri.app/), [React](https://react.dev/), [xterm.js](https://xtermjs.org/), [Zustand](https://zustand.docs.pmnd.rs/), [russh](https://github.com/warp-tech/russh), [FreeRDP](https://www.freerdp.com/), [LibVNCServer / LibVNCClient](https://github.com/LibVNC/libvncserver), [Radix UI](https://www.radix-ui.com/), and [shadcn/ui](https://ui.shadcn.com/).

Development has also been assisted by tools such as Codex, Copilot, CodeBuddy, Lingma, and Antigravity, as well as models or platforms including ChatGPT, Gemini, GLM, Claude, Kimi, Doubao, and Qwen.
