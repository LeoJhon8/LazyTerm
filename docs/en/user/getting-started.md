# Getting Started

> [简体中文](../../user/getting-started.md) | **English**

This guide explains how to obtain or run LazyTerm from source, along with the data and credential boundaries relevant to first use.

## Obtaining the Application

Prebuilt availability depends on the current release. Check [GitHub Releases](https://github.com/LeoJhon8/LazyTerm/releases) first. The repository currently contains these build paths:

| Platform | Build target |
| --- | --- |
| Android | ARM64 APK for physical devices running Android 7.0 (API 24) or later |
| Windows | x64, NSIS / MSI |
| macOS | Apple Silicon, DMG / App |
| Linux | Build from source after installing system dependencies |

If no artifact matches your platform, follow the source instructions below.

The Android application ID is `com.lazyterm`. The ARM64 APK in each release is intended for physical devices. x86_64 APKs are only for emulator debugging and are not published with stable releases.

## Source Prerequisites

- Node.js 20+
- npm
- Rust 1.85+ stable toolchain
- Platform prerequisites for Tauri 2

Windows additionally requires or benefits from:

- Microsoft Edge WebView2 Runtime
- Visual Studio 2022 C++ Build Tools and the Windows 10/11 SDK
- .NET SDK 8+ for the MsTscAx RDP sidecar
- FreeRDP and LibVNCClient development files for embedded RDP/VNC

See [Windows development setup](../developer/development-setup-windows.md) for the complete procedure.

## Installing Dependencies

Run from the repository root:

```powershell
npm ci
```

Use `npm install` only when intentionally adding or upgrading dependencies because it can modify `package-lock.json`.

## Starting the Application

Start the complete desktop application:

```powershell
npm run tauri:dev
```

Start only the frontend development server:

```powershell
npm run dev
```

When running only the frontend, terminal, protocol, and system functionality that depends on Tauri IPC is unavailable.

## First Use

1. Open Quick Connect or New Connection from the welcome page.
2. Select local terminal, SSH, RDP, VNC, serial, or Telnet.
3. Before saving reusable remote connections, create credentials in Settings; profiles reference credential IDs.
4. Use tabs and split panes to manage multiple sessions.
5. To reuse a pane group across restarts, save the current multi-pane tab as a workspace template.
6. Configure terminal behavior, appearance, layout, AI, credentials, and data sync in Settings.

To launch a command-line tool such as Claude Code, choose New Connection → Local terminal, set the working directory and startup command, and open the saved connection from the session tree. For a one-off launch, choose Quick Connect → Local terminal → Customize local terminal. The interactive-tool option keeps output visible after the terminal exits and lets you restart it manually.

### First Use on Android

1. Download `LazyTerm_<version>_android_arm64.apk` from the Release and allow installation from the current source when Android asks.
2. Create or import an SSH profile, choose password, private-key, or interactive authentication, and connect.
3. Open sessions, history, and quick commands from the bottom navigation. These mobile entries can be hidden or enabled again in Settings.
4. Use the mobile terminal key bar for `Esc`, `Tab`, arrow, and `Ctrl` key sequences.
5. Open Settings > About & Updates to check for updates. LazyTerm downloads the APK, checks the SHA-256 digest when available, then opens the Android installer for confirmation.

Android currently supports SSH, profiles, history, quick commands, themes, multiple terminal tabs, background continuity, and automatic reconnect. It does not include local shells, Telnet, serial, RDP, VNC, SFTP, desktop split panes/workspace templates, the AI assistant, or Git configuration sync.

## Configuring the AI Assistant

1. With the vault unlocked, add a service profile in AI settings.
2. Enter a profile name, OpenAI-compatible service URL, model and API key.
3. Save the profile. LazyTerm stores the key in the vault. Leave the key field blank when editing to keep the existing key.
4. In layout settings, add the AI assistant to a sidebar and open it to start a conversation.

The endpoint must use HTTP or HTTPS. LazyTerm calls a compatible `/v1/chat/completions` endpoint and supports SSE streaming.

## Data and Recovery

- Settings, the session tree, workspace templates, and quick commands are stored in WebView localStorage.
- Ordinary tabs close on exit. Pinned tabs save their configuration and layout and attempt to reconnect after vault unlock at the next launch.
- Credentials are stored as an encrypted vault document. A master-password vault must be unlocked after startup before its complete credentials can be used.
- Git configuration sync is explicitly triggered by the user and treats localStorage as the source of truth.

Common application data directories:

| Platform | Path |
| --- | --- |
| Windows | `%APPDATA%/LazyTerm/` |
| macOS | `~/Library/Application Support/LazyTerm/` |
| Linux | `~/.config/LazyTerm/` |
| Android | Android-managed application data for `com.lazyterm` |

The exact storage-file location can vary between WebView and packaging environments. Before exporting, syncing, or clearing data, confirm the scope in the application's data settings.

## Next Steps

- [Features](./features.md)
- [Shortcuts](./shortcuts.md)
- [Troubleshooting](./troubleshooting.md)
