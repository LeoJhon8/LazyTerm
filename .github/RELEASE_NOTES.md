## 26.121.6370 更新 / Changes

- 桌面端分屏常驻显示会话名称和图标。当前面板的标题栏和边框高亮，最大化和关闭按钮不再遮挡终端首行。
- 最大化时，选中的面板在工作区右侧独立打开，其余面板保留原有分屏布局、比例和字号。从固定工作区分出的标签排在普通标签区首位。
- 拖动标签时，竖线标出插入位置，松手后再调整顺序。在目标标签上停留约 400 毫秒即可预览该工作区，再拖入面板选择分屏方向。按 Esc 可取消并返回原工作区。
- 改进 Windows 原生远程桌面与其他会话混合分屏时的拖放预览和焦点高亮同步。

- Desktop panes now show the session name and icon in a dedicated header. The active pane has a highlighted header and border, and the maximize and close buttons leave the first terminal line visible.
- Maximizing a pane opens it in a tab to the right of the workspace. The remaining panes keep their layout, split ratios, and font sizes. Panes from pinned workspaces open at the start of the unpinned group.
- A vertical line shows where a tab will land. Tabs move only when you drop. Pause over a tab for about 400 ms to preview its workspace, then drag into a pane to choose a split direction. Press Esc to return to the original workspace.
- Improved drop previews and focus highlighting when native Windows Remote Desktop shares a workspace with other sessions.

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
