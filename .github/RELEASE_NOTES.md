## 本次更新 / What's new

### 中文

- **SSH 代理与跳板机** 在「设置 → 代理管理」中保存 SOCKS5 或 HTTP CONNECT 代理，也可以选择已保存的直连 SSH 会话作为单级跳板机。重连、tmux 和桌面端 SFTP 会按所选路径连接。
- **应用代理** 可为检查更新与下载、桌面端 AI 请求分别选择代理。默认跟随系统，也可直连或使用已保存的 SOCKS5、HTTP 代理。指定代理不可用时会提示错误，不会自动改用直连。
- **应用内更新** 在「关于」页可以取消下载，重新打开页面后仍可操作。GitHub API 不可用时会尝试从校验清单查找安装包。Android 在安装授权后复核 APK，macOS 在打开前校验磁盘映像。
- **桌面端** 视图切换快捷键仅在工作区获得焦点时生效。开发版和安装版现在使用独立的数据目录。

### English

- **SSH proxies and jump hosts** — Save a SOCKS5 or HTTP CONNECT proxy in Settings, or use a saved direct SSH connection as a single jump host. Reconnects, tmux and desktop SFTP follow the selected route.
- **App proxy** — Choose separate routes for updates and desktop AI requests. Follow the system default, connect directly or select a saved SOCKS5 or HTTP proxy. If a selected proxy fails, LazyTerm reports the error without switching to a direct connection.
- **In-app updates** — Cancel a download from About, even after reopening the page. If the GitHub API is unavailable, LazyTerm checks the release checksum file for an installer. Android rechecks the APK after installation permission is granted. macOS verifies the disk image before opening it.
- **Desktop** — View shortcuts work only while the workspace has focus. Development and installed copies now store their data separately.

## 下载 / Downloads

- `LazyTerm_*_windows_x64-setup.exe`：Windows x64，推荐安装程序 / recommended Windows installer
- `LazyTerm_*_windows_x64.msi`：Windows x64，适合集中部署 / MSI package for managed deployment
- `LazyTerm_*_macos_arm64.dmg`：macOS Apple Silicon
- `LazyTerm_*_android_arm64.apk`：Android 7.0+ ARM64 真机 / Android 7.0+ ARM64 devices

Android 版当前支持 SSH、配置、历史、快捷命令、主题、多终端标签、后台保活、自动重连和应用内更新；不包含桌面版的其他协议与工作区功能。x86_64 APK 仅供模拟器调试，不作为发布产物。

The Android app currently includes SSH, profiles, history, quick commands, themes, multiple terminal tabs, background continuity, automatic reconnect, and in-app updates. It does not include the desktop-only protocols or workspace features. x86_64 APKs are for emulator debugging only and are not release artifacts.

Windows 和 macOS 安装包未使用商业代码签名证书，SmartScreen 或 Gatekeeper 可能提示发布者未知。安装前请核对 `SHA256SUMS.txt`。

Windows and macOS installers do not use a commercial code-signing certificate. SmartScreen or Gatekeeper may show an unknown-publisher warning. The Android APK uses LazyTerm's stable release key so upgrades can verify and retain the application identity. Verify `SHA256SUMS.txt` before installing. In-app updates compare available GitHub and Gitee versions and prefer GitHub when both offer the same version.

构建来源证明可使用 GitHub CLI 验证：

```powershell
gh attestation verify .\LazyTerm_<version>_windows_x64-setup.exe --repo LeoJhon8/LazyTerm
```

Build provenance can be verified with GitHub CLI:

```bash
gh attestation verify ./LazyTerm_<version>_macos_arm64.dmg --repo LeoJhon8/LazyTerm
```
