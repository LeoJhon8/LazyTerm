# Platforms, updates and releases

> [简体中文](../../spec/platform.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Connections](./connections.md) · [Remote desktops](./remote-desktop.md) · [Mobile impact](./change-impact.md#link-11) · [Native impact](./change-impact.md#link-12) · [Release impact](./change-impact.md#link-13)

[Availability](#plat-01) · [Android](#plat-02) · [App proxy](#plat-03) · [Updates](#rel-01) · [Releases and mirroring](#rel-02)

## PLAT-01

**Desktop application identifiers.** Desktop Dev uses `com.lazy.term.dev` before Tauri creates any windows. The installed app keeps `com.lazy.term`. When both run, directories derived from the identifiers stay separate, including the default WebView2 user data folders on Windows. Dev starts fresh when its directory is empty, leaves earlier data in place and never falls back to the installed app's directory if initialization fails. [Prototype](./prototype.md#proto-01) uses a separate identifier. Mobile identifiers stay unchanged.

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

## PLAT-03

**App proxy.** Settings → Proxies offers a default of Follow system (desktop client defaults or the Android system proxy selector for each URL), Direct or a saved SOCKS5 or HTTP proxy. Update checks and downloads share one override. AI requests have their own override. Both inherit the app default unless set to Direct or a saved proxy. Show only supported uses per PLAT-01. Exclude SSH jump hosts and preserve routing for SSH, other connections and Git sync.

- Direct bypasses system and environment proxies in the HTTP client. Reuse [SSH-04](./connections.md#ssh-04) endpoints, credential references and validation. SOCKS5 resolves targets remotely. HTTP proxies use CONNECT for HTTPS. Never fall back to system settings or direct access for a broken reference, unsupported type, unavailable credential or failed proxy. Keep invalid selections visible for correction. Never log secrets.
- Resolve the selection at the start of each check, download or AI request. Keep in-flight requests, redirects, fallback sources and checksums within a check on the same route. Store selections locally per [DATA-01](./data.md#data-01).
- Use defaults only when no preference record exists. Block affected requests on storage, parsing, schema or version errors and prompt for reselection. Apply changes after a successful save. On Android, follow the system decision for each target and redirect. Never silently bypass a selector failure.
- Distinguish proxy authentication rejection (including CONNECT 407), unreachable proxy, timeout and destination failure. SOCKS5 supports 1–255 UTF-8 bytes per username and password independently. Send IPv6 literals as IPv6 addresses and let the proxy resolve domain names. Preserve TLS verification, AI streaming and cancellation. Never forward service credentials across origins on redirect.
- Bound native HTTP buffering and preserve order and all data for slow readers. Stopping or timing out must also release requests waiting for the consumer. Coalesce pending cookie snapshots during successive updates while retaining the latest state and the existing storage format.
- Give each Android system proxy lookup ID its own deadline and deliver exactly one result. On cancellation or timeout, unbind and release capacity promptly. Late replies must not restart the request or affect new lookups. If canceled PAC calls still occupy workers, wait for capacity within the original deadline. Queuing or reconnecting must not reset it. Stalled calls must not permanently exhaust capacity.
- On reload or unload, release the previous page's update checks and AI requests in system, direct and explicit proxy modes, including requests waiting for headers or a reader. Preserve independent installer downloads, other pages' resources and each route's redirect policy. Apply cookies in memory immediately and persist updates in order in the background. Disk writes must not block other requests from reading cookies.
- Use the same error classification for update checks, downloads and AI requests. Never attribute a direct request failure, including a download redirect limit, to a proxy. Retain specific proxy handshake errors.
- **Acceptance**　With default A and AI set to Direct, updates use A and AI bypasses system proxies. Deleting A causes a manual check or new download to report an invalid selection. Automatic checks stay silent and AI remains direct.

## REL-01

**Update discovery.** Automatic and manual checks, checksums and installer downloads share the [PLAT-03](#plat-03) update selection. On supported platforms, check 30 seconds after startup unless the last automatic check was less than 24 hours ago. If an authenticated proxy needs the vault, defer the automatic check until it is available without consuming the 24-hour interval. Reevaluate if selections change. Record the timestamp immediately before querying and keep failures silent. Avoid repeated automatic reminders for the same version. The About page supports manual checks, downloads and installation.

1. Automatic and manual checks query the latest GitHub Release and the Gitee Release page concurrently. Each request has a five-second timeout including the response body. If the GitHub API query fails, try the latest release's `SHA256SUMS.txt` from the same repository. Accept only [REL-02](#rel-02) filenames for the platform and architecture and pin the download URL to the corresponding version tag.
2. A matching installer listed by GitHub qualifies for comparison without probing its download URL. Report download failures when the user starts a download or update. Compare the three numeric components, prefer GitHub on ties and offer only versions newer than the installed one.
3. A failed Gitee query does not invalidate a GitHub result. If GitHub cannot confirm a matching version, offer a newer Gitee installer when available. Otherwise, manual checks report that the latest version could not be confirmed and automatic checks stay silent. An outdated mirror alone cannot establish that the app is up to date.
4. For Android GitHub assets, validate a matching SHA-256 digest when available and fail on mismatch. Hand installation to the system installer. This optional check does not cover every platform and source.

**Downloads and cancellation.** Allow 30 seconds for connection and response headers and 30 seconds without body data. Do not cap total time while data keeps arriving. Let users cancel downloads from About, including after reopening and when updating immediately. Cancellation and timeout must close the request, discard partial files, release the download slot and allow retry without installing. Show neutral cancellation feedback and an error on timeout. Install only completed packages after applicable checks.

**Integrity and installation.** Require HTTP 200 for full downloads. Reject partial responses, empty files and mismatches with a known length. Associate the actual Android digest with the download URL. When a later check obtains SHA-256 for that URL, verify the cached file before installation too. Block installation and allow another download if verification fails.

- Isolate desktop packages by app identifier and download ID. Start only the recorded file for that job so concurrent Dev and installed copies cannot overwrite each other. Reject HTML error pages. Clear readiness for missing, damaged or invalid packages and allow another download. Keep valid files on permission denial or installer cancellation.
- Preserve the file and prompt for retry on temporary locks, permission errors, I/O failures and system query errors. If Android cannot retrieve APK information, block installation, keep the file and allow retry or download. Confirmed package name, version or signature mismatches still invalidate the package.
- On macOS, verify the DMG and exit only when verification and the system open command both succeed. Limit each command separately. On timeout, stop the command and release the installation lock. Preserve sessions on failure and allow retry or download. Confirmed invalid files require a new download.
- At startup, clean up only packages for the current platform and partial files that match the download naming rules and were last modified at least seven days ago in this app's update directory. Skip active files, links and files with uncertain ownership or access. Cleanup failures must not block startup.
- Android stores known checksums by URL in native memory for the current run. Register each checksum as soon as a manual or automatic check obtains it. Before handing off to the installer, include checksums received during the permission prompt. Block mismatches and retain package name, version and signature checks.

**Download status and cancellation.** About uses revisions to prevent older snapshots, events or download results from overwriting newer state. Distinguish an accepted cancellation from a finished job. A cancel click during download must stop Update now from automatically installing. If completion won the race, retain the verified file for a new explicit installation. A previous job's cancellation or completion must not affect a new download.

**Acceptance example**　In TUN mode, if GitHub lists a newer version and Gitee lists an older one than the installed version, offer the GitHub update even when the download host is temporarily unreachable. If both the API and fallback manifest fail, the same Gitee result leaves the latest version unconfirmed.

## REL-02

**Releases and mirroring.** GitHub is the upstream. Automatic version generation uses the UTC time of the latest commit before version synchronization or current UTC if Git metadata is missing. The `v` tag's three numeric components must match `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` and `src-tauri/tauri.conf.json`. The annotated tag points to the commit containing the version files and release notes. Pushing the tag triggers the release workflow.

Validate the release, prepare a draft, collect Windows, macOS and Android artifacts, then generate `SHA256SUMS.txt` and attestations before publishing. Preserve published assets. The Gitee workflow pushes only `main` one way. It does not automatically copy tags or release assets. In-app Gitee checks operate independently of repository mirroring.

Keep `LazyTerm`, the three-component version and platform architecture in installer names. See the [release process](../developer/release-process.md) for formats. Use the slash logo for Windows installation, uninstallation and shortcuts. Sign Android releases with a stable key and keep signing material outside the repository.

**Embedded Agent.** Desktop and Android packages include all three [SSH-05](./connections.md#ssh-05) Linux executables for ARM64, hard-float ARMv7 and x86_64. Standalone archives identify version, architecture, source and SHA-256. Use the independent three-part version in `agent/Cargo.toml` across all architectures, the bundled version file and standalone archives. Manage releases in this repository without bumping Agent on client releases. After stabilization, favor backward compatibility and limit updates to necessary fixes, compatibility or explicit feature changes. Missing assets block packaging. The manual packaging workflow publishes no release. Prototype and iOS provide no deployment capability.

**Acceptance example**　Even when GitHub is reachable, select a valid newer Gitee package. Choose GitHub for equal versions. Linux skips automatic checks.

**Implementation**　[`platform.ts`](../../../src/lib/platform.ts) · [`useAndroidSshBackground.ts`](../../../src/hooks/useAndroidSshBackground.ts) · [`useUpdateNotification.ts`](../../../src/hooks/useUpdateNotification.ts) · [`update-config.ts`](../../../src/config/update-config.ts) · [`updateService.ts`](../../../src/services/updateService.ts) · [`app_http.rs`](../../../src-tauri/src/protocol/app_http.rs) · [`updater.rs`](../../../src-tauri/src/protocol/updater.rs) · [`update-version.js`](../../../scripts/update-version.js) · [`release.yml`](../../../.github/workflows/release.yml) · [`mirror-gitee.yml`](../../../.github/workflows/mirror-gitee.yml)
