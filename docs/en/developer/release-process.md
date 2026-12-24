# Release Process

> [简体中文](../../developer/release-process.md) | **English**

This guide covers desktop and Android release operations. Update the [platform and release SPEC](../spec/platform.md) before changing release or update behavior. GitHub is the upstream for code, tags and releases. Gitee automatically mirrors only `main`. GitHub Packages is unused for app distribution.

## Release Contents

Stable releases use a strict `vMajor.Minor.Patch` tag such as `v26.81.2912` and contain:

| File | Purpose |
| --- | --- |
| `LazyTerm_<version>_windows_x64-setup.exe` | Recommended Windows x64 installer |
| `LazyTerm_<version>_windows_x64.msi` | Windows x64 managed-deployment package |
| `LazyTerm_<version>_macos_arm64.dmg` | macOS Apple Silicon disk image |
| `LazyTerm_<version>_android_arm64.apk` | Android 7.0+ ARM64 installer with application ID `com.lazyterm` |
| `SHA256SUMS.txt` | SHA-256 checksums for all installers |

GitHub also provides source archives corresponding to the tag. The workflow uses GitHub OIDC to generate build provenance for installers, verifiable with `gh attestation verify`.

## One-time Setup

### GitHub

1. Under `Settings > Actions > General > Workflow permissions`, allow workflows to write repository contents so `GITHUB_TOKEN` can create releases and upload assets.
2. Enable release immutability under `Settings > General > Releases`. The workflow creates a draft, uploads every asset, and only then publishes it.
3. A ruleset protecting `v*` tags is recommended to limit who can create or delete release tags.
4. Create the `breaking-change`, `enhancement`, `feature`, `bug`, `fix`, `documentation`, and `skip-changelog` labels for automatic release-note categories when practical.

Android releases also require these stable-signing Repository secrets:

| Name | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Base64 content of the Android release keystore |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Release key alias |
| `ANDROID_KEY_PASSWORD` | Release key password |

Keep an offline backup of the release keystore. Losing it prevents future APKs from upgrading existing `com.lazyterm` installations. The keystore and password files are excluded by `.gitignore` and must never be committed.

Android `versionCode` is derived as a monotonically increasing UTC-minute value reconstructed from the three-component timestamp version. It does not use Tauri's default component concatenation, which can make a newer date appear to Android as a downgrade.

### Gitee

When the mirror remains at `LeoJohn8/LazyTerm`, configure the following in the GitHub repository:

| Type | Name | Value |
| --- | --- | --- |
| Repository secret | `GITEE_USERNAME` | A user with write access to the Gitee repository |
| Repository secret | `GITEE_TOKEN` | A Gitee personal token used for Git HTTPS pushes and the API |
| Repository variable (optional) | `GITEE_REPOSITORY` | Defaults to `LeoJohn8/LazyTerm`; override after migration |

`GITEE_TOKEN` needs at least repository read/write permission. The first synchronization creates or updates the `main` branch. If the Gitee repository still uses another default branch, change its default branch to `main` after the first successful synchronization. If `GITEE_REPOSITORY` changes, review the Gitee update source URL in `src/config/update-config.ts` as well.

`.github/workflows/mirror-gitee.yml` mirrors `main` on pushes to that branch or manual dispatch. It leaves Gitee-only references intact and does not automatically copy tags or release assets. Retry code mirroring separately from GitHub Releases. Avoid developing directly on the mirror branch.

The current Windows and macOS artifacts do not have commercial code signing. Until certificates are introduced, release notes must retain the unknown-publisher warning. Android APKs must use the stable release key. All signing credentials must only be stored in GitHub Actions secrets.

## Prepare a Version

The [Linux Agent](./linux-agent.md) has an independent version in this repository. Reuse the shipped Agent for ordinary client releases. After stabilization, favor backward compatibility and limit updates to necessary fixes, compatibility or feature changes. For a new Agent version, bump the three-part version in `agent/Cargo.toml`, synchronize `agent/Cargo.lock`, run `.\scripts\package-linux-agent.ps1` and include all three executables, `VERSION` and checksums under `src-tauri/native/linux-agent/` with their source. Desktop and Android embed these files at compile time. The manual workflow provides standalone archives. Application updates leave remote installations unchanged.

From a clean `main` branch, run:

```powershell
git switch main
git pull --ff-only
npm ci
npm run version:sync
npm run version:check
$releaseVersion = (Get-Content .\package.json -Raw | ConvertFrom-Json).version
git diff -- package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json
```

`version:sync` derives a three-component, Windows-compatible version from the latest Git commit's UTC time and synchronizes:

- `package.json`
- `package-lock.json` (top level and root package)
- `src-tauri/tauri.conf.json`
- `src-tauri/Cargo.toml`
- `src-tauri/Cargo.lock`

An explicit version can also be selected:

```powershell
npm run version:set -- 26.81.2912
```

After reviewing the version and changes, commit and create an annotated tag:

```powershell
git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json
git commit -m "准备发布 LazyTerm v$releaseVersion"
git tag -a "v$releaseVersion" -m "LazyTerm v$releaseVersion"
git push origin main
git push origin "v$releaseVersion"
```

Do not push a tag before updating the version files. The release workflow requires the tag and all five version locations to match and fails before building if any value differs.

## Automated Release Gates

After a valid tag is pushed, `.github/workflows/release.yml`:

1. Validates the tag, manifest versions, and lock-file versions.
2. Creates or reuses a draft release and generates release notes.
3. Builds Windows x64 NSIS/MSI, macOS Apple Silicon DMG, and Android ARM64 APK artifacts in parallel.
4. Collects artifacts and generates `SHA256SUMS.txt`.
5. Generates GitHub artifact attestations for every asset.
6. Publishes the GitHub Release and marks it Latest only after every preceding step succeeds.

Do not move or reuse a tag after a build failure. Correct the cause and rerun failed jobs to reuse the draft. Preserve published assets and publish a new version for corrections.

`workflow_dispatch` only retries a complete release for an existing tag. It does not create an ad hoc version from a branch.

## Dual-source In-app Updates

The app queries the GitHub Releases API and Gitee Release page concurrently. If the GitHub API query fails, the app also reads `SHA256SUMS.txt` via [GitHub's latest release asset link](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases). It matches the filenames above to identify the version and platform and pins the download URL to the corresponding tag. Review the manifest patterns in `update-config.ts` when changing artifact names.

Checks skip installer download probes. The app selects the newer matching installer and prefers GitHub on ties. If GitHub cannot confirm a version and Gitee offers no update, manual checks report that the latest version could not be confirmed. See [REL-01](../spec/platform.md#rel-01).

Installer filenames on Gitee must retain the `LazyTerm` prefix and three-component numeric version for the page parser to recognize them. After release, manually run Check for updates once from networks where GitHub is reachable and unreachable.

## Post-release Verification

```powershell
$releaseVersion = (Get-Content .\package.json -Raw | ConvertFrom-Json).version
gh release view "v$releaseVersion" --repo LeoJhon8/LazyTerm
gh release verify "v$releaseVersion" --repo LeoJhon8/LazyTerm
```

After downloading an asset, compare its SHA-256 checksum and verify provenance:

```powershell
Get-FileHash .\LazyTerm_*_windows_x64-setup.exe -Algorithm SHA256
gh attestation verify .\LazyTerm_*_windows_x64-setup.exe --repo LeoJhon8/LazyTerm
```

Finally, maintainers manually check Windows installation and startup, macOS mounting and startup, Android ARM64 installation, SSH and system-installer upgrades, dual-source version selection and behavior when one source is unavailable. x86_64 APKs remain emulator-only and are never uploaded to Releases.
