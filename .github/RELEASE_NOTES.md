## 26.121.10706 更新 / Changes

### 桌面版

- **收起 AI 助手后，回复生成和会话接管会在后台继续。** 需要确认的命令仍会等待你批准。要结束任务，请展开助手并选择「停止」或「停止接管」。
- 切换「对话」和「接管会话」时，两个面板各自保留输入和滚动位置。收起助手再打开，会回到原来的面板，并保留已选会话、执行权限和 Shell 设置。
- 桌面深色外观采用暖灰和薄荷绿，跟随外观的深色终端使用梅紫底色。精简标题栏、标签页和侧栏的边框与阴影。会话树下方有空余位置时，躺着玩手机的小人会随连接、传输和接管状态变换姿势。
- 连接 RDP 后，右键点击会话标签，选择「适应窗口大小」即可调整远程桌面分辨率。如果远端未调整分辨率，客户端会在本地缩放画面。

### Desktop changes

- **Collapsing the AI assistant keeps replies and session control running in the background.** Commands that require approval still wait for your confirmation. To stop a task, reopen the assistant and use its stop button.
- Chat and session control now keep separate drafts and scroll positions. Reopening the assistant restores the last panel, selected session, permissions and shell settings.
- The desktop dark theme pairs warm gray with mint accents. Terminals that follow the dark appearance use a plum background. The title bar, tabs and sidebars have lighter borders and shadows. When there is room below the session tree, the mascot changes poses during connections, transfers and AI control.
- Right-click a connected RDP tab and choose **Fit to window** to adjust the remote desktop resolution. If the remote resolution stays the same, LazyTerm scales the display locally.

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
