# 发布流程

> **简体中文** | [English](../en/developer/release-process.md)

本文说明 LazyTerm 的桌面与 Android 发行操作。修改发布或更新逻辑先改 [平台与发布 SPEC](../spec/platform.md)。GitHub 是代码、Tag 和 Release 的唯一上游，Gitee 仅自动镜像 `main` 分支。GitHub Packages 不用于分发应用。

## 发布内容

正式版本使用严格的 `vMajor.Minor.Patch` Tag，例如 `v26.81.2912`，并包含：

| 文件 | 用途 |
| --- | --- |
| `LazyTerm_<version>_windows_x64-setup.exe` | Windows x64 推荐安装程序 |
| `LazyTerm_<version>_windows_x64.msi` | Windows x64 集中部署包 |
| `LazyTerm_<version>_macos_arm64.dmg` | macOS Apple Silicon 磁盘映像 |
| `LazyTerm_<version>_android_arm64.apk` | Android 7.0+ ARM64 真机安装包，包名 `com.lazyterm` |
| `SHA256SUMS.txt` | 所有安装包的 SHA-256 校验值 |

GitHub 还会提供与 Tag 对应的源码归档。工作流通过 GitHub OIDC 为安装包生成构建来源证明，可使用 `gh attestation verify` 验证。

## 一次性配置

### GitHub

1. 在 `Settings > Actions > General > Workflow permissions` 允许工作流写入仓库内容，使 `GITHUB_TOKEN` 能创建 Release 和上传资产。
2. 在 `Settings > General > Releases` 启用 Release immutability。工作流会先创建草稿、上传全部资产，最后公开。
3. 建议使用 ruleset 保护 `v*` Tag，限制发布 Tag 的创建和删除权限。
4. 建议创建 `breaking-change`、`enhancement`、`feature`、`bug`、`fix`、`documentation` 和 `skip-changelog` 标签，供自动 Release Notes 分类。

Android 发布还需要把固定发布签名配置为 Repository secrets：

| 名称 | 内容 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Android 发布密钥库文件的 Base64 内容 |
| `ANDROID_KEYSTORE_PASSWORD` | 密钥库密码 |
| `ANDROID_KEY_ALIAS` | 发布密钥别名 |
| `ANDROID_KEY_PASSWORD` | 发布密钥密码 |

发布密钥库必须离线备份；丢失后将无法为已安装的 `com.lazyterm` 应用提供可覆盖升级的 APK。密钥库和密码文件均由 `.gitignore` 排除，禁止提交到仓库。

Android `versionCode` 由三段时间版本还原出的 UTC 分钟数生成并保持单调递增，不直接使用 Tauri 的默认三段拼接规则；否则跨日期发布可能被 Android 误判为降级。

### Gitee

Gitee 镜像仓库保持为 `LeoJohn8/LazyTerm` 时，在 GitHub 仓库中配置：

| 类型 | 名称 | 内容 |
| --- | --- | --- |
| Repository secret | `GITEE_USERNAME` | 有 Gitee 仓库写权限的用户名 |
| Repository secret | `GITEE_TOKEN` | Gitee 私人令牌，用于 Git HTTPS 推送和 API |
| Repository variable（可选） | `GITEE_REPOSITORY` | 默认 `LeoJohn8/LazyTerm`，迁移镜像仓库时覆盖 |

`GITEE_TOKEN` 至少需要仓库读写权限。首次同步会创建或更新 `main` 分支。如果 Gitee 仓库仍使用其他默认分支，首次同步成功后应在 Gitee 仓库设置中把默认分支改为 `main`。如果修改 `GITEE_REPOSITORY`，同步核对 `src/config/update-config.ts` 中的 Gitee 更新源地址。

`.github/workflows/mirror-gitee.yml` 在推送 `main` 或手动触发时单向同步该分支，不自动同步 Tag 和 Release 资产，也不删除 Gitee 独有引用。代码镜像失败可独立重跑，不影响 GitHub Release。请勿直接在镜像分支开发。

当前 Windows 和 macOS 产物没有商业代码签名。引入证书前，Release Notes 必须保留未知发布者提示。Android APK 必须使用固定发布密钥签名，所有签名凭据只能存放在 GitHub Actions secrets 中。

## 准备版本

[Linux Agent](./linux-agent.md) 与客户端同仓管理，版本独立。客户端常规发布沿用已交付的 Agent。稳定后优先兼容旧版本，仅在必要修复、兼容或能力变化时升级。发布新的 Agent 时先调整 `agent/Cargo.toml` 的三段版本并同步 `agent/Cargo.lock`，再运行 `.\scripts\package-linux-agent.ps1`，将三种架构的 `src-tauri/native/linux-agent/` 文件、`VERSION` 及校验清单与源码一并交付。桌面与 Android 编译时直接内置这些文件。独立压缩包由手动工作流提供，应用升级不触发远端安装。

在干净的 `main` 分支执行：

```powershell
git switch main
git pull --ff-only
npm ci
npm run version:sync
npm run version:check
$releaseVersion = (Get-Content .\package.json -Raw | ConvertFrom-Json).version
git diff -- package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json
```

`version:sync` 根据最近一次 Git 提交的 UTC 时间生成符合 Windows 限制的三段数字版本，并同步：

- `package.json`
- `package-lock.json`（顶层和根包）
- `src-tauri/tauri.conf.json`
- `src-tauri/Cargo.toml`
- `src-tauri/Cargo.lock`

也可以显式指定版本：

```powershell
npm run version:set -- 26.81.2912
```

确认版本和变更后提交并创建附注 Tag：

```powershell
git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json
git commit -m "准备发布 LazyTerm v$releaseVersion"
git tag -a "v$releaseVersion" -m "LazyTerm v$releaseVersion"
git push origin main
git push origin "v$releaseVersion"
```

不要先推 Tag 再修改版本文件。发布工作流要求 Tag 与五个版本位置完全一致，任一不一致都会在构建前失败。

## 自动发布门禁

推送合法 Tag 后，`.github/workflows/release.yml` 会：

1. 校验 Tag 格式、版本文件与锁文件。
2. 创建或复用草稿 Release，并生成变更记录。
3. 并行构建 Windows x64 的 NSIS/MSI、macOS Apple Silicon 的 DMG 与 Android ARM64 真机 APK。
4. 汇总产物并生成 `SHA256SUMS.txt`。
5. 为全部资产生成 GitHub artifact attestations。
6. 所有步骤成功后公开 GitHub Release 并标记为 Latest。

构建失败时不要移动或复用 Tag。修复原因后重跑失败任务，草稿 Release 会被复用。正式 Release 一旦公开，不应覆盖资产，修复必须使用新版本。

`workflow_dispatch` 只用于针对已有 Tag 重试完整发布，不会从分支临时创建版本。

## 应用内双源更新

应用并行查询 GitHub Releases API 和 Gitee Release 页面。GitHub API 查询失败时，应用还会通过 [GitHub 最新发布附件链接](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) 读取 `SHA256SUMS.txt`，按上表的文件名识别版本和平台，再生成固定到该 Tag 的下载地址。调整产物名时同步检查 `update-config.ts` 中的清单匹配规则。

检查更新时不探测安装包下载链路。两源都有匹配安装包时选择较新版本，同版本优先 GitHub。若 GitHub 无法确认版本且 Gitee 没有新版，手动检查应提示无法确认最新版本。详见 [REL-01](../spec/platform.md#rel-01)。

Gitee 页面上的安装包文件名必须保留 `LazyTerm` 前缀和三段数字版本，否则解析器不会识别。发布后应分别在可访问和不可访问 GitHub 的网络环境中手工执行一次“检查更新”。

## 发布后验证

```powershell
$releaseVersion = (Get-Content .\package.json -Raw | ConvertFrom-Json).version
gh release view "v$releaseVersion" --repo LeoJhon8/LazyTerm
gh release verify "v$releaseVersion" --repo LeoJhon8/LazyTerm
```

下载资产后核对 SHA-256 并验证来源证明：

```powershell
Get-FileHash .\LazyTerm_*_windows_x64-setup.exe -Algorithm SHA256
gh attestation verify .\LazyTerm_*_windows_x64-setup.exe --repo LeoJhon8/LazyTerm
```

最后由维护者快速人工检查 Windows 安装/启动、macOS 挂载/启动、Android ARM64 真机安装/SSH/系统安装器升级，以及应用内双源版本选择和单源不可用时的行为。x86_64 APK 仅用于模拟器调试，不上传到 Release。
