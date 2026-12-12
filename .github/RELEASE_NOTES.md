## 26.121.3029 更新 / Changes

- 桌面版新增统一的 SFTP 文件管理侧栏。通过会话或标签页菜单打开后，可用标题栏的 SFTP 图标收起和展开。侧栏默认位于右侧，可在布局设置中移到左侧。
- SFTP 在浏览期间保持会话，从已连接的标签页打开时可复用 SSH 连接，减少切换目录时的等待。
- 支持拖入文件和目录以加入上传列表，支持递归下载目录。收起侧栏时，传输会继续。
- 导航按钮区分浏览历史和上级目录。双击目录时显示加载反馈，较长的远程路径优先显示末尾。

- The desktop app has a unified SFTP file manager. Open it from a session or tab menu and toggle it with the SFTP icon in the title bar. It opens on the right by default and can move to the left in Layout settings.
- The file manager keeps its SFTP session open while browsing and can reuse an active SSH tab's connection, reducing wait times when switching directories.
- Drop files or folders onto the panel to add them to the upload list, or download folders recursively. Transfers continue when the panel is collapsed.
- Separate buttons go back in browsing history or up to the parent directory. Double-clicking a folder shows a loading indicator. Long remote paths show the end of the path by default.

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
