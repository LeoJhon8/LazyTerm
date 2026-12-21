## 本次更新 / What's new

### 桌面端

- 新建连接和快速连接共用连接类型排序。拖动时显示原尺寸预览，单列用插入线、网格用轮廓提示落点，当前表单和输入内容保持不变。
- 统一 RDP、VNC、Telnet 和串口连接的必填项校验与提交方式。编辑 Telnet 和串口连接时可按回车保存。刷新串口列表仅在设备名为空时自动选择首项。
- 会话树、标签页和设置使用一致的选中标记。单击 tmux 子项可保留选中，双击连接或切换到已打开的会话。
- 调整侧栏宽度或分屏比例时，窗口失焦会结束拖动并保留当前尺寸。通知在鼠标和键盘焦点都离开后才继续倒计时。

### Android

- 标签仍可在栏内拖动排序，拖出标签栏松开会取消排序，避免误触分屏。
- 统一标签选中标记、连接状态和操作反馈。历史命令保留轻触执行、长按或点更多打开菜单的操作。

### Desktop changes

- New Connection and Quick Connect share the same connection type order. A full-size drag preview and an insertion line or grid outline show where the item will land while preserving your current form and draft.
- RDP, VNC, Telnet and serial forms now share validation and submission rules across entry points. Press Enter to save Telnet or serial edits. Refreshing serial ports only selects the first device if the device name is empty.
- The session tree, tabs and settings use consistent selection markers. Click a tmux entry to select it and double-click to connect or switch to its open session.
- Sidebar and split resizing stops at the current size when the window loses focus. Timed notifications resume only after both the pointer and keyboard focus leave.

### Android changes

- Drag tabs within the tab bar to reorder them. Releasing outside the bar cancels reordering and prevents accidental splits.
- Updated tab selection, connection status and action feedback. In history, tap to run a command or long press or tap the more button to open its menu.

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
