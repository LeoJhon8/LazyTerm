## 本次更新 / What's new

### 桌面端

- 连接类型、会话树、标签页和快捷命令统一了拖动提示。悬停时显示六点手柄，开始拖动后鼠标才变为抓手。插入线表示排序位置，文件夹轮廓表示移入该文件夹。
- 在快捷命令管理中，拖动命令内容、时间或手柄都能排序。勾选、编辑和删除仍可单独操作。底部命令栏拖动排序时不会发送命令。
- 拖出标签分屏时，高亮区域和方向图标会标明落点。将文件拖入 SFTP 侧栏时，松开即可加入上传列表。
- 键盘排序的预览和落位动画节奏一致，并支持系统的减少动态效果设置。

### Android

- 编辑终端快捷栏时，拖动按键左侧的手柄即可看到按键预览和目标轮廓。松开后新顺序立即生效。

### Desktop changes

- Connection types, session tree rows, tabs and quick commands now share drag feedback. Hover to reveal the six-dot grip. The cursor changes to a hand when dragging starts. Lines mark insertion points, and an outlined folder accepts the item.
- Reorder quick commands by dragging the command, timestamp or grip. Selection, edit and delete controls remain independent. Dragging in the bottom bar never sends a command.
- A highlighted area and direction icon show where a tab will split a pane. Drop files on the SFTP sidebar to add them to the upload list.
- Keyboard sorting now uses consistent preview and drop timing and respects reduced motion preferences.

### Android changes

- In the terminal key bar editor, drag the grip on the left to preview the key and see its destination. Release to apply the new order immediately.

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
