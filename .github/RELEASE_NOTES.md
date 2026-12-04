## 26.120.6332 更新 / Changes

- 重启后可恢复并重新连接固定标签页，改进 SSH 凭据处理和 tmux 会话恢复。
- 桌面标题栏可直接展开或收起会话、历史命令和 AI 助手面板。点击会话或历史命令的面板标题即可展开搜索。
- 首页区分新建连接与临时连接。支持保存本地终端配置，改进 Windows 上 Git Bash 的识别和 WSL 工作目录处理。
- 重新组织界面、终端与连接设置，改进快捷命令编辑和通知显示。
- 移除独立的 AI CLI 会话入口。可继续在本地终端运行 CLI 工具，或使用内置 AI 助手。

- Restore and reconnect pinned tabs after restarting. SSH credential handling and tmux session restoration have also improved.
- Open or collapse the Sessions, Command History, and AI Assistant panels from the desktop title bar. Click the Sessions or Command History panel title to open its search box.
- The home screen has separate actions for saved and temporary connections. Save local terminal profiles and use improved Git Bash detection and WSL working directory handling on Windows.
- Interface, terminal, and connection settings are easier to find. Quick command editing and notification display have also been updated.
- The dedicated AI CLI session entry has been removed. CLI tools can still run in a local terminal, and the built-in AI Assistant is still available.

## 下载 / Downloads

- `LazyTerm_*_windows_x64-setup.exe`：Windows x64，推荐安装程序 / recommended Windows installer
- `LazyTerm_*_windows_x64.msi`：Windows x64，适合集中部署 / MSI package for managed deployment
- `LazyTerm_*_macos_arm64.dmg`：macOS Apple Silicon
- `LazyTerm_*_android_arm64.apk`：Android 7.0+ ARM64 真机 / Android 7.0+ ARM64 devices

Android 版当前支持 SSH、配置、历史、快捷命令、主题、多终端标签、后台保活、自动重连和应用内更新；不包含桌面版的其他协议与工作区功能。x86_64 APK 仅供模拟器调试，不作为发布产物。

The Android app currently includes SSH, profiles, history, quick commands, themes, multiple terminal tabs, background continuity, automatic reconnect, and in-app updates. It does not include the desktop-only protocols or workspace features. x86_64 APKs are for emulator debugging only and are not release artifacts.

Windows and macOS installers do not use a commercial code-signing certificate. SmartScreen or Gatekeeper may show an unknown-publisher warning. The Android APK uses LazyTerm's stable release key so upgrades can verify and retain the application identity. Verify `SHA256SUMS.txt` before installing. In-app updates compare available GitHub and Gitee versions and prefer GitHub when both offer the same version.

构建来源证明可使用 GitHub CLI 验证：

```powershell
gh attestation verify .\LazyTerm_<version>_windows_x64-setup.exe --repo LeoJhon8/LazyTerm
```

Build provenance can be verified with GitHub CLI:

```bash
gh attestation verify ./LazyTerm_<version>_macos_arm64.dmg --repo LeoJhon8/LazyTerm
```
