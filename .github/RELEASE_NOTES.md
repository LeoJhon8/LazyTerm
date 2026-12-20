## 本次更新 / What's new

### 桌面端

- 统一深浅色主题下的标题栏、会话树、标签页和设置界面，调整文字、间距和选中状态，让界面层次更清晰。
- 快速连接和新建连接默认选中列表中的第一种连接类型，切换类型时弹窗尺寸保持稳定。编辑连接的字段顺序也与新建连接一致。
- 编辑 RDP 和 VNC 连接时，可以选择已保存的凭据，也可以直接修改或清空之前手动输入的密码。
- 「允许查看已保存的连接密码」现在同时适用于 SSH、RDP 和 VNC。默认关闭，升级时沿用原 SSH 开关状态。开启并解锁凭据保险库后，可在编辑连接时点击眼睛图标查看原密码。

### Android

- 调整深浅色主题、工具栏和设置界面的配色与间距，保留适合触屏操作的布局。
- 桌面图标换成炭黑底、白色斜切标志。标志两侧留出更多空间，在深色壁纸和圆形图标下也更容易辨认。
- SSH 后台运行通知使用同一款斜切标志，方便在状态栏找到 LazyTerm。
- 从后台返回首页时，Logo 会重播一次连接动效。开启系统的减少动态效果选项后，Logo 保持静止。

### macOS

- 应用图标改用炭黑色圆角底板和白色斜切标志，在深色程序坞中更醒目。

### Desktop changes

- Light and dark themes now use consistent typography, spacing, and selection colors across the title bar, session tree, tabs, and settings.
- Quick Connect and New Connection open with the first connection type in your list selected. The dialog stays the same size when you switch types, and the edit form follows the same field order as the new connection form.
- When editing RDP and VNC connections, you can select a saved credential or edit and clear a previously typed password directly in the password field.
- “Allow revealing saved connection passwords” now covers SSH, RDP, and VNC. It defaults to off and keeps your previous SSH setting on upgrade. When enabled, unlock the credential vault and select the eye icon while editing a connection to see its saved password.

### Android changes

- Updated colors and spacing in the toolbars and settings for both themes while keeping the touch-friendly layout.
- The launcher icon now pairs a white LazyTerm mark with a charcoal background. Extra padding keeps the mark clear of circular edges and makes it easier to spot on dark wallpapers.
- The background SSH notification now uses the same mark in the status bar.
- The connection animation plays once when you return to the home screen from the background. The logo stays still when reduced motion is enabled.

### macOS changes

- The app icon now uses a white mark on a rounded charcoal background for better contrast in a dark Dock.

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
