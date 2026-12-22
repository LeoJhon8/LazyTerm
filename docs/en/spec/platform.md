# Platforms, updates and releases

> [简体中文](../../spec/platform.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Connections](./connections.md) · [Remote desktops](./remote-desktop.md) · [Mobile impact](./change-impact.md#link-11) · [Native impact](./change-impact.md#link-12) · [Release impact](./change-impact.md#link-13)

[Availability](#plat-01) · [Android](#plat-02) · [Updates](#rel-01) · [Releases and mirroring](#rel-02)

## PLAT-01

**Desktop application identifiers.** Desktop Dev uses `com.lazy.term.dev` before Tauri creates any windows. The installed app keeps `com.lazy.term`. When both run, directories derived from the identifiers stay separate, including the default WebView2 user data folders on Windows. Dev starts fresh when its directory is empty, leaves earlier data in place and never falls back to the installed app's directory if initialization fails. Demo and mobile retain their own identifiers.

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

1. Automatic and manual checks query the latest GitHub Release and the Gitee Release page concurrently. Each request has a five-second timeout including the response body. If the GitHub API query fails, try the latest release's `SHA256SUMS.txt` from the same repository. Accept only [REL-02](#rel-02) filenames for the platform and architecture and pin the download URL to the corresponding version tag.
2. A matching installer listed by GitHub qualifies for comparison without probing its download URL. Report download failures when the user starts a download or update. Compare the three numeric components, prefer GitHub on ties and offer only versions newer than the installed one.
3. A failed Gitee query does not invalidate a GitHub result. If GitHub cannot confirm a matching version, offer a newer Gitee installer when available. Otherwise, manual checks report that the latest version could not be confirmed and automatic checks stay silent. An outdated mirror alone cannot establish that the app is up to date.
4. For Android GitHub assets, validate a matching SHA-256 digest when available and fail on mismatch. Hand installation to the system installer. This optional check does not cover every platform and source.

**Acceptance example**　In TUN mode, if GitHub lists a newer version and Gitee lists an older one than the installed version, offer the GitHub update even when the download host is temporarily unreachable. If both the API and fallback manifest fail, the same Gitee result leaves the latest version unconfirmed.

## REL-02

**Releases and mirroring.** GitHub is the upstream. Automatic version generation uses UTC from the latest commit or current UTC if Git metadata is missing. The `v` tag's three numeric components must match `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json`.

Validate the release, prepare a draft, collect Windows, macOS and Android artifacts, then generate `SHA256SUMS.txt` and attestations before publishing. Preserve published assets. The Gitee workflow pushes only `main` one way. It does not automatically copy tags or release assets. In-app Gitee checks operate independently of repository mirroring.

Keep `LazyTerm`, the three-component version and platform architecture in installer names. See the [release process](../developer/release-process.md) for formats. Use the slash logo for Windows installation, uninstallation and shortcuts. Sign Android releases with a stable key and keep signing material outside the repository.

**Acceptance example**　Even when GitHub is reachable, select a valid newer Gitee package. Choose GitHub for equal versions. Linux skips automatic checks.

**Implementation**　[`platform.ts`](../../../src/lib/platform.ts) · [`useAndroidSshBackground.ts`](../../../src/hooks/useAndroidSshBackground.ts) · [`useUpdateNotification.ts`](../../../src/hooks/useUpdateNotification.ts) · [`update-config.ts`](../../../src/config/update-config.ts) · [`updateService.ts`](../../../src/services/updateService.ts) · [`updater.rs`](../../../src-tauri/src/protocol/updater.rs) · [`update-version.js`](../../../scripts/update-version.js) · [`release.yml`](../../../.github/workflows/release.yml) · [`mirror-gitee.yml`](../../../.github/workflows/mirror-gitee.yml)
