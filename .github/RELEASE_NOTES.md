## 26.121.6719 更新 / Changes

### Android

- 通过标签栏的键盘图标打开或收起终端软键盘。轻点、滚动和选字不会自动弹出键盘。双指缩放可调整字号，查看历史输出时可一键回到底部。
- 长按终端文字即可选词，拖动手柄调整范围。工具栏提供复制、粘贴、复制整屏、全选和查找，长按按钮可查看说明。「复制整屏」仅复制可见文字，「全选」包含历史输出。
- 开启「选中即复制」后，首次长按选词会保留剪贴板内容，方便直接粘贴。拖动调整选区后，松手即可自动复制。
- 编辑快捷栏时，可点选修饰键和方向键组合出 Shift+←，也可直接输入 Ctrl+A 或 Shift+Tab。长按方向组合键可连续发送。
- 单行快捷命令可选择「仅填入」，确认后再手动执行。历史命令可复制、编辑后执行或保存为快捷命令。新增会话切换列表和连接状态提示。

### Android changes

- Use the keyboard icon in the tab bar to show or hide the terminal keyboard. Tapping, scrolling and selecting text no longer open it. Pinch to change the font size or jump back to the bottom with one tap.
- Long-press a word and drag the handles to adjust the selection. The toolbar offers Copy, Paste, Copy screen, Select all and Find. Hold a button for details. Copy screen copies visible text, while Select all includes scrollback.
- With Copy on select enabled, the initial long press preserves your clipboard so you can paste. Drag to adjust the selection and release to copy it automatically.
- Tap modifiers and arrows to create shortcuts such as Shift+←, or type combinations such as Ctrl+A and Shift+Tab. Hold an arrow shortcut to repeat it.
- Use Insert only to review a single-line quick command before running it. Copy a history entry, edit it before running, or save it as a quick command. The new session switcher shows connection status.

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
