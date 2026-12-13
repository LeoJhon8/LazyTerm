## 26.121.5375 更新 / Changes

- SFTP 上传和下载遇到同名文件时，可逐个选择覆盖、跳过或停止传输。下载完成后才替换本地文件，若检测到目标在传输期间发生变化，下载会停止。
- 递归下载保留空目录，在 macOS 上覆盖普通文件时保留读写和执行权限。修复了部分服务器刷新目录时路径不断变长的问题。
- 将标签页拖入另一工作区时保留原有分屏布局。修复了切换分屏后终端抢走搜索框焦点的问题。
- 改进终端启动输出和中文字符显示。普通本地终端连续快速退出时，最多自动重试 3 次，之后可手动重启。
- JSON 备份和 Git 同步会检查会话端口，并指出需要修正的会话。选择 Git 仓库只保存目录，点击「同步文件」后才写入配置。「推送」只提交 `lazy-term-config.json`，再推送当前分支。

- SFTP uploads and downloads let you overwrite, skip, or stop at each filename conflict. Downloads replace local files only after writing finishes and stop if the destination has changed.
- Recursive downloads preserve empty folders. On macOS, overwriting a regular file preserves its read, write, and execute permissions. Refreshing a directory on some servers no longer adds repeated path prefixes.
- Dragging a tab into another workspace preserves its split layout. Switching panes now lets you type in the search box without the terminal taking focus.
- Improved startup output and rendering of multibyte characters. If a local shell repeatedly exits shortly after launch, LazyTerm retries up to three times and then offers a manual restart.
- JSON backup and Git sync identify sessions with invalid ports. Selecting a Git folder only saves its location. Sync writes the configuration file. Push commits only `lazy-term-config.json` before pushing the current branch.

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
