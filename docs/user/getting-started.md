# 快速开始

> **简体中文** | [English](../en/user/getting-started.md)

这份文档说明如何获取或从源码运行 LazyTerm，以及首次启动时需要了解的数据与凭据边界。

## 获取应用

预构建产物是否可用取决于当前发布版本，请先查看 [GitHub Releases](https://github.com/LeoJhon8/LazyTerm/releases)。当前仓库包含以下构建路径：

| 平台 | 构建目标 |
| --- | --- |
| Android | ARM64 真机 APK，Android 7.0（API 24）及以上 |
| Windows | x64，NSIS / MSI |
| macOS | Apple Silicon，DMG / App |
| Linux | 安装系统依赖后从源码构建 |

如果没有适合当前平台的产物，请按下面步骤从源码运行。

Android 应用包名为 `com.lazyterm`。Android Release 中的 ARM64 APK 用于真机安装；x86_64 APK 仅用于开发者在模拟器中调试，不随正式版本发布。

## 源码运行要求

- Node.js 20+
- npm
- Rust 1.85+ stable toolchain
- Tauri 2 对应平台的系统依赖

Windows 还需要或建议安装：

- Microsoft Edge WebView2 Runtime
- Visual Studio 2022 C++ Build Tools 与 Windows 10/11 SDK
- `.NET SDK 8+`，用于构建 MsTscAx RDP sidecar
- FreeRDP 与 LibVNCClient 开发文件，用于内嵌 RDP/VNC

完整 Windows 配置见 [Windows 开发环境](../developer/development-setup-windows.md)。

## 安装依赖

在仓库根目录执行：

```powershell
npm ci
```

只有在主动新增或升级依赖时才使用 `npm install`，因为它可能修改 `package-lock.json`。

## 启动应用

启动完整桌面应用：

```powershell
npm run tauri:dev
```

只启动前端开发服务器：

```powershell
npm run dev
```

仅启动前端时，依赖 Tauri IPC 的终端、协议和系统功能不可用。

## 首次使用

1. 从欢迎页打开“快速连接”或“新建连接”。
2. 选择本地终端、SSH、RDP、VNC、串口或 Telnet。
3. 保存常用连接前，先在设置中创建凭据；远程配置会引用凭据 ID。
4. 使用标签页和分屏管理多个会话。
5. 如果要跨启动复用分屏组合，将当前多面板标签页保存为工作区模板。
6. 在设置中调整终端、外观、布局、AI 助手、凭据和数据同步。

要一键运行 Claude Code 等命令行工具，在「新建连接 → 本地终端」填写工作目录和启动命令，保存后可从会话树打开。临时运行可用「快速连接 → 本地终端 → 自定义本地终端」。勾选交互式工具选项后，终端退出会保留输出，并可手动重新启动。

### Android 首次使用

1. 从 Release 下载 `LazyTerm_<version>_android_arm64.apk`，按系统提示允许当前来源安装应用。
2. 新建或导入 SSH 配置，选择密码、私钥或交互式认证后连接。
3. 从底部导航打开会话、历史和快捷命令；这些移动入口可以在设置中隐藏或重新开启。
4. 连接时可使用移动终端按键栏输入 `Esc`、`Tab`、方向键与 `Ctrl` 组合键。
5. 在“设置 > 关于与更新”检查更新。应用下载 APK，有匹配的 SHA-256 校验值时进行核对，再交给 Android 系统安装器确认升级。

Android 当前支持 SSH、配置、历史、快捷命令、主题、多终端标签、后台保活与自动重连。它不提供本地 Shell、Telnet、串口、RDP、VNC、SFTP、桌面分屏/工作区模板、AI 助手或 Git 配置同步。

## 配置 AI 助手

1. 解锁凭据保险库，在 AI 设置中选择「新增接口配置」。
2. 填写配置名称、OpenAI 兼容服务地址、模型和 `API Key`。
3. 保存配置。应用会将密钥写入保险库，编辑时留空可保留原密钥。
4. 在布局设置中将 AI 助手放入侧栏，打开助手开始对话。

服务地址应为 HTTP 或 HTTPS。LazyTerm 会请求兼容的 `/v1/chat/completions` 接口，并支持 SSE 流式响应。

## 数据与恢复

- 设置、会话树、工作区模板和快捷命令保存在 WebView localStorage。
- 普通标签页退出后不恢复。已固定的标签页保存连接配置和布局，下次启动并解锁保险库后尝试重连。
- 凭据以加密保险库文档保存；启用主密码后，每次启动需要先解锁才能使用完整凭据。
- Git 配置同步需要用户显式触发，并以 localStorage 为主数据源。

常见应用数据目录：

| 系统 | 路径 |
| --- | --- |
| Windows | `%APPDATA%/LazyTerm/` |
| macOS | `~/Library/Application Support/LazyTerm/` |
| Linux | `~/.config/LazyTerm/` |
| Android | Android 系统管理的 `com.lazyterm` 应用数据目录 |

不同 WebView 或打包环境的实际存储文件位置可能有所差异。导出、同步或清理数据前，应先在应用的数据设置中确认范围。

## 下一步

- [功能说明](./features.md)
- [快捷键](./shortcuts.md)
- [常见问题](./troubleshooting.md)
