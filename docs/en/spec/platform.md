# Platforms, updates and releases

> [简体中文](../../spec/platform.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Connections](./connections.md) · [Remote desktops](./remote-desktop.md) · [Mobile impact](./change-impact.md#link-11) · [Native impact](./change-impact.md#link-12) · [Release impact](./change-impact.md#link-13)

[Availability](#plat-01) · [Android](#plat-02) · [Updates](#rel-01) · [Releases and mirroring](#rel-02)

## PLAT-01

**Availability.** Filter entry points by platform and respect backend capabilities. Desktop provides multi-protocol workspaces, SFTP, AI, backups and Git sync. Mobile focuses on SSH and excludes local shells, Telnet, serial, RDP, VNC, SFTP, desktop splits and templates, AI and Git sync.

| Platform | Distribution | In-app package |
| --- | --- | --- |
| Windows x64 | NSIS and MSI, both RDP backends | `.exe` |
| macOS Apple Silicon | DMG, FreeRDP | `.dmg` |
| Linux | Source builds with native graphical dependencies | Unsupported |
| Android 7.0+ (API 24) ARM64 | Signed `com.lazyterm` APK. x86_64 is for emulator debugging only | Architecture-matched `.apk` |
| iOS / iPadOS | SSH adaptation in progress, manually triggered unsigned device and simulator artifacts, no production release | Unsupported |

- Mobile tabs can reorder only inside the tab bar. Dragging out never previews or creates a split. Releasing outside cancels the reorder. Existing split panes keep maximize (move into a separate tab) and close controls visible in a header with at least 44px touch targets clear of terminal content.
- Android and iOS history rows share separate command and more targets of at least 44px. Tap a command to send it. Long press or tap more to open the menu without sending. iOS retains only broadcast and delete, with existing confirmation and panel dismissal rules. Copy, edit and run, and save as a quick command remain Android-only history menu actions.

## PLAT-02

**Android.** Support SSH profiles, multiple tabs, history, quick commands, themes, font size and configurable mobile keys. History and quick-command entries, key bar and SSH background service start enabled. Back dismisses transient surfaces, nested pages, dialogs and panels in priority order. At the root, prompt on first Back and try to move the app to the background on a second Back within 2 seconds.

With background service enabled, count connecting, authenticating, connected and reconnecting SSH sessions for the foreground service. Report zero when disabled. Background interruptions, recovery and final failures can trigger system notifications. The service, remote tmux and automatic reconnect are independent. Replay the logo animation once on returning home from the background and keep it still with reduced motion.

## REL-01

**Update discovery.** On supported platforms, check 30 seconds after startup unless the last automatic check was less than 24 hours ago. Save the timestamp before the request and keep failures silent. Avoid repeated automatic reminders for the same version. The About page supports manual checks, downloads and installation.

1. Request the latest GitHub Release, match the installer and probe asset reachability. Then query the Gitee Release page. Source requests have a 5-second timeout.
2. Compare the three numeric components of both available versions. Choose the newer, preferring GitHub on ties. Use a sole available source. Report an error if neither is available. Offer updates only above the installed version.
3. For Android GitHub assets, validate a matching SHA-256 digest when available and fail on mismatch. Hand installation to the system installer. This optional check does not cover every platform and source.

## REL-02

**Releases and mirroring.** GitHub is the upstream. Automatic version generation uses UTC from the latest commit or current UTC if Git metadata is missing. The `v` tag's three numeric components must match `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json`.

Validate the release, prepare a draft, collect Windows, macOS and Android artifacts, then generate `SHA256SUMS.txt` and attestations before publishing. Preserve published assets. The Gitee workflow pushes only `main` one way. It does not automatically copy tags or release assets. In-app Gitee checks operate independently of repository mirroring.

Keep `LazyTerm`, the three-component version and platform architecture in installer names. See the [release process](../developer/release-process.md) for formats. Use the slash logo for Windows installation, uninstallation and shortcuts. Sign Android releases with a stable key and keep signing material outside the repository.

**Acceptance example**　Even when GitHub is reachable, select a valid newer Gitee package. Choose GitHub for equal versions. Linux skips automatic checks.

**Implementation**　[`platform.ts`](../../../src/lib/platform.ts) · [`useAndroidSshBackground.ts`](../../../src/hooks/useAndroidSshBackground.ts) · [`useUpdateNotification.ts`](../../../src/hooks/useUpdateNotification.ts) · [`update-config.ts`](../../../src/config/update-config.ts) · [`updateService.ts`](../../../src/services/updateService.ts) · [`updater.rs`](../../../src-tauri/src/protocol/updater.rs) · [`update-version.js`](../../../scripts/update-version.js) · [`release.yml`](../../../.github/workflows/release.yml) · [`mirror-gitee.yml`](../../../.github/workflows/mirror-gitee.yml)
