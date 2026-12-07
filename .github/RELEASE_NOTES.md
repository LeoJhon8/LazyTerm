## 26.120.11043 更新 / Changes

- 统一新建、临时连接和编辑的表单布局，操作按钮固定在右下角。连接表单点击外侧时保持打开，系统设置可点击外侧关闭。
- 统一 SSH 认证选项和 Windows 远程、VNC 的凭据选择样式。启用对应设置并解锁凭据保险库后，可在编辑连接时查看已保存的 SSH 密码。
- 统一本地终端的 Shell 选择和管理员开关。临时连接先选 Shell，再点击连接。
- 改进会话搜索、快捷命令管理和错误通知的布局。

- Connection creation, quick connect, and editing use a consistent layout with actions fixed at the bottom right. Clicking outside keeps connection forms open and closes System Settings.
- Updated the SSH authentication options and the credential picker shared by Windows Remote Desktop and VNC. Enable password viewing in settings and unlock the credential vault to reveal a saved SSH password while editing a connection.
- Local terminal dialogs share a shell picker and a run-as-administrator switch. In Quick Connect, select a shell before clicking Connect.
- Improved the layout of session search, quick command management, and error notifications.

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
