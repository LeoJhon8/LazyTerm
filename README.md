<h1 align="center"><img src="./src-tauri/icons/LazyTerm.svg" width="64" height="64" align="middle" alt="">&nbsp; LazyTerm</h1>

<p align="center">在桌面端并排使用终端与远程桌面，在 Android 上通过 SSH 连接主机</p>

<p align="center">
  <a href="https://github.com/LeoJhon8/LazyTerm/releases"><img src="./docs/assets/readme/releases.svg" width="176" height="40" alt="前往 GitHub Releases 下载 LazyTerm"></a>
</p>

<p align="center">
  <a href="#当前构建平台">支持平台</a> &nbsp;·&nbsp;
  <a href="./docs/user/getting-started.md">快速开始</a> &nbsp;·&nbsp;
  <a href="./docs/README.md">文档</a> &nbsp;·&nbsp;
  <a href="./README_EN.md">English</a>
</p>

## 演示

<p align="center">
  <a name="拖拽分屏工作区"></a>
  <img src="./docs/assets/demo/split-workspace.gif" width="960" alt="LazyTerm 拖拽标签页创建分屏工作区演示">
</p>

<p align="center"><em>拖动标签页，将多个终端并排放在同一工作区。</em></p>

<details>
  <summary><a name="终端与快捷命令"></a><strong>终端与快捷命令</strong></summary>

<p align="center">
  <img src="./docs/assets/demo/terminal-workflow.gif" width="960" alt="LazyTerm 模拟终端与快捷命令演示">
</p>

</details>

<details>
  <summary><a name="自动重连"></a><strong>自动重连</strong></summary>

<p align="center">
  <img src="./docs/assets/demo/automatic-reconnect.gif" width="960" alt="LazyTerm 连接中断后自动重连演示">
</p>

</details>

> 以上录屏使用英文界面。运行 `npm run tauri:dev:prototype` 可在 [LazyTerm Prototype](./docs/prototype.md) 体验模拟连接、虚拟传输、移动端 SSH 界面、组合异常和密集工作区。会话和文件仅保存在内存中。

## 当前构建平台

| 平台 | 当前构建路径 | 支持范围 |
| --- | --- | --- |
| **Android ARM64** | GitHub Actions 生成签名 APK | SSH 移动端功能 |
| **Windows x64** | GitHub Actions 生成 NSIS / MSI；也可本地构建 | 完整桌面功能；FreeRDP、MsTscAx |
| **macOS Apple Silicon** | GitHub Actions 生成 DMG；也可本地构建 | 完整桌面功能；FreeRDP |
| **Linux** | 安装 Tauri 与原生库依赖后从源码构建 | 完整桌面功能；FreeRDP |

预构建产物、SHA-256 校验文件和构建来源证明统一发布到 [GitHub Releases](https://github.com/LeoJhon8/LazyTerm/releases)。应用内更新比较 GitHub 与 Gitee 可用安装包的版本，同版本优先 GitHub。维护者发布步骤见[发布流程](./docs/developer/release-process.md)。

### Android 支持范围

Android 正式版支持 Android 7.0（API 24）及以上的 ARM64 真机，应用包名为 `com.lazyterm`。移动端当前专注于 SSH，支持：

- SSH 密码、私钥和交互式认证，以及保存和管理 SSH 配置。
- 多终端标签、命令历史、快捷命令、主题与终端字体设置。
- 可隐藏的历史/快捷命令入口，以及 `Esc`、`Tab`、方向键、`Ctrl` 等移动终端按键栏。
- SSH 后台保活、状态通知、自动重连，以及应用内检查、下载并调用系统安装器更新 APK。

Android 当前不提供本地 Shell、Telnet、串口、RDP、VNC、SFTP、桌面分屏/工作区模板、AI 助手和 Git 配置同步。x86_64 APK 仅用于开发阶段的模拟器调试，不作为正式发布产物。

### iOS 适配状态

iPhone 和 iPad 的 SSH 客户端正在适配中。可通过 GitHub Actions 手动构建未签名真机 IPA 和模拟器应用，暂无正式签名版本。参见 [iOS 云端构建与开发说明](./docs/developer/ios.md)。

## 核心能力

LazyTerm 使用 Tauri 2、React 19、TypeScript 和 Rust 构建。桌面版把本地 Shell、SSH、RDP、VNC、串口、Telnet 与 SFTP 文件传输整合到一个可分屏、可定制的工作区；Android 版面向随身 SSH 运维，提供适合触屏的精简界面。

它适合同时管理多台主机、混合使用字符终端与远程桌面，或为不同项目保存可重复打开的连接与布局模板。

### 会话与工作区

- **统一多协议工作区**：本地终端、SSH、Telnet、串口、RDP 和 VNC 使用相同的标签页与分屏模型。
- **递归分屏与工作区模板**：支持任意层级的横向/纵向分屏，并可保存会话组合、比例、焦点和字体覆盖。
- **可定制应用布局**：会话树、历史和 AI 助手可放在左右侧栏，快捷命令显示在底部。
- **现代终端体验**：基于 xterm.js，提供搜索、自动补全、命令时间线、快捷命令、历史记录和字体缩放。

### 远程访问与传输

- **[应用代理](./docs/user/features.md#应用代理)** 可为更新检查与下载、AI 请求分别指定 SOCKS5、HTTP 代理或直连，也可跟随应用默认设置。
- **[SSH 代理](./docs/user/features.md#ssh-代理)** 可为每个连接选择 SOCKS5、HTTP CONNECT 或单级 SSH 跳板机。重连、后台会话和桌面 SFTP 沿用该选择。
- **[后台会话](./docs/user/features.md#ssh-后台模式与后台会话)** 会话树统一列出 tmux 和 LazyTerm Agent 的后台会话，支持指定名称、创建和恢复。
- **[Linux Agent](./docs/developer/linux-agent.md)** 桌面端和 Android 可经 SSH 确认安装内置的 ARM64、ARMv7 硬浮点或 x86_64 版本，创建、分离和恢复远端 Shell。
- **Android SSH 真机版**：支持 ARM64 Android 设备，提供 SSH 配置、多终端标签、历史命令、快捷命令、主题、移动端按键栏、后台保活与应用内更新。
- **两条 RDP 路径**：FreeRDP 在 WebView 内通过 Canvas 渲染；Windows 可选 MsTscAx 原生宿主。
- **完整 VNC 交互**：支持区域帧、远端光标、剪贴板、文本输入、组合键和远端尺寸调整。
- **SFTP 文件传输**：通过可折叠侧栏浏览远端目录，支持持久会话、批量上传/下载、进度展示和取消操作。
- **自适应图形质量**：根据焦点、面板可见性和应用可见性调整 RDP/VNC 帧率与图像质量。

### 连接与配置

- **连接可靠性**：统一展示连接阶段和错误；SSH、Telnet、串口、RDP、VNC 对可重试故障执行退避重连。
- **凭据保险库**：敏感字段使用 AES-GCM 加密，支持可选主密码；会话配置只保存凭据引用。
- **AI 助手**：通过 OpenAI 兼容接口流式对话，也可在确认目标和权限后接管 SSH 或本地终端会话。
- **配置同步与更新**：主要配置可显式同步到 Git 仓库，并提供应用更新检查、下载与安装能力。

## 协议支持

| 能力 | 前端体验 | 后端实现 | 说明 |
| --- | --- | --- | --- |
| 本地 Shell | xterm.js 终端 | portable-pty | 支持工作目录、Shell、管理员模式和启动命令 |
| SSH | xterm.js 终端 | russh | 支持密码、私钥及交互式认证路径 |
| Telnet | xterm.js 终端 | Tokio TCP | 适合兼容旧设备与服务 |
| 串口 | xterm.js 终端 | serialport | 支持常用波特率、数据位、校验位和流控 |
| RDP | Canvas / 原生子窗口 | FreeRDP / MsTscAx | MsTscAx 仅 Windows 可用 |
| VNC | Canvas | LibVNCClient FFI | 支持输入、光标、剪贴板和质量策略 |
| SFTP | 文件管理侧栏 | russh-sftp | 支持上传、下载、远端浏览、进度和取消 |

## 使用概览

1. 从欢迎页、快速连接或会话树新建连接。
2. 使用标签页和分屏同时放置终端、RDP 与 VNC 会话。
3. 将常用连接按文件夹组织；多面板布局可另存为工作区模板。
4. 从 SSH 节点选择上传或下载。SFTP 默认打开右侧模块栏，并在标题栏显示图标。
5. 在设置中配置外观、终端行为、布局插槽、凭据、AI 助手和 Git 同步。
6. 使用专注模式或沉浸模式减少界面干扰。

## 常用快捷键

| 快捷键 | 功能 |
| --- | --- |
| <kbd>Ctrl</kbd> + <kbd>F</kbd> | 搜索当前终端缓冲区 |
| <kbd>Ctrl</kbd> + <kbd>鼠标滚轮</kbd> | 调整当前终端字体大小 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>C</kbd> | 复制终端选中内容 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>V</kbd> | 粘贴到终端 |
| <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>F</kbd> | 切换专注模式 |
| <kbd>F11</kbd> | 切换沉浸模式 |

完整说明见 [快捷键文档](./docs/user/shortcuts.md)。

## 文档

| 文档 | 内容 |
| --- | --- |
| [文档索引](./docs/README.md) | 所有用户与开发者文档 |
| [项目 SPEC](./SPEC.md) | 产品行为、模块边界与验收条件。修改项目时先更新对应条款 |
| [开发管理规范](./docs/process/README.md) | 需求、原型、开发、人工验收与模板 |
| [全局联动修改清单](./docs/spec/change-impact.md) | 从变更的能力、状态或规则反查使用方，再按清单核对遗漏和差异 |
| [前端设计规范](./docs/spec/frontend-design.md) | 主题、排版、组件、桌面与移动端布局、交互状态和验收场景 |
| [快速开始](./docs/user/getting-started.md) | 环境、启动与首次使用 |
| [功能说明](./docs/user/features.md) | 各协议与工作区能力 |
| [故障排查](./docs/user/troubleshooting.md) | 连接、构建和原生依赖问题 |
| [架构设计](./docs/developer/architecture.md) | 状态归属、连接编排、IPC 和持久化边界 |
| [开发工作流](./docs/developer/development-workflow.md) | 日常开发与变更注意事项 |

## 快速开始

### 环境要求

- Node.js 20+
- npm
- Rust 1.85+ stable toolchain
- [Tauri 2 对应平台的系统依赖](https://v2.tauri.app/start/prerequisites/)

Android 开发还需要 JDK 17、Android SDK 36、Build Tools 36.1.0、NDK 25.1.8937393，以及对应的 Rust Android 目标。

Windows 开发建议额外准备：

- Microsoft Edge WebView2 Runtime
- Visual Studio 2022 C++ Build Tools 与 Windows 10/11 SDK
- .NET SDK 8+，用于构建 MsTscAx sidecar
- FreeRDP 与 LibVNCClient 开发文件

完整步骤见 [Windows 开发环境](./docs/developer/development-setup-windows.md)。

Linux（Debian / Ubuntu）可先安装基础依赖：

```bash
sudo apt update
sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file libssl-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev
```

macOS 构建图形协议还需要：

```bash
brew install libvncserver freerdp
```

### 安装并启动

```powershell
npm ci
npm run tauri:dev
```

只启动前端开发服务器：

```powershell
npm run dev
```

### 构建安装包

Windows 原生 RDP sidecar：

```powershell
npm run build:msrdpax-sidecar:release
```

构建桌面应用：

```powershell
npm run tauri:build
```

`tauri:build` 会先执行 `scripts/update-version.js`，根据最近一次 Git 提交的 UTC 时间同步版本号。

Android x86_64 模拟器调试版：

```powershell
npm run tauri -- android build --target x86_64 --apk --debug
```

Android ARM64 正式版由发布工作流使用固定签名构建；签名材料不进入 Git 仓库。

### 编译与代码检查

```powershell
npm run lint
& .\node_modules\.bin\tsc.cmd -p tsconfig.app.json --noEmit
cargo check --manifest-path .\src-tauri\Cargo.toml
```

## 架构概览

```text
React UI
  -> Zustand 运行时与配置 Store
  -> Connection Supervisor / Readiness / Quality
  -> Protocol Connectors
  -> Tauri invoke / event / binary Channel
  -> Rust protocol backend
  -> PTY / SSH / FreeRDP / LibVNCClient / serialport / sidecar
```

- `tabs.ts` 是会话连接状态的应用级唯一数据源。
- Connector 隔离 UI 与协议后端，并负责监听器和连接资源的前端生命周期。
- `ConnectionSupervisor` 处理 generation、错误分类和自动重连。
- RDP/VNC 帧通过 Tauri 二进制 Channel 传输；文本终端主要使用会话级事件。
- Rust 后端持有实际会话句柄、异步任务、FFI 客户端和原生 sidecar。

完整说明见 [架构设计](./docs/developer/architecture.md)，RDP 双后端细节见 [RDP 架构](./docs/developer/rdp-architecture.md)。

## 项目结构

<details>
  <summary>查看前端和原生端目录</summary>

```text
src/
  components/             # 布局、会话视图、弹窗、模块和基础 UI
  connectors/             # 本地、SSH、RDP、VNC、串口和 Telnet 连接器
  services/connection/    # 重连、就绪屏障、质量策略和错误归类
  services/               # Tauri IPC 与应用服务
  store/                  # Zustand 运行时状态和持久化配置
  lib/                    # 工作区、凭据、布局和事件等领域逻辑
  hooks/                  # 终端、视图模式和弹窗 Hook
  types/                  # 会话、IPC 与工作区模板类型
  i18n/                   # 中英文界面文案

src-tauri/
  src/protocol/           # PTY、SSH、SFTP、RDP、VNC、串口、Telnet、Git、更新
  src/state.rs            # 后端活跃会话注册表
  src/lib.rs              # Tauri 插件、状态注入和 command 注册
  native/msrdpax-host/    # Windows 原生 RDP sidecar
  native/freerdp-runtime/ # Windows FreeRDP 运行时
  capabilities/           # Tauri 权限配置
```

</details>

## 数据与安全边界

- 右键固定的标签页会保存连接配置和分屏布局，重启应用后自动尝试重连。普通标签页随应用退出而关闭。
- 设置、会话树、工作区模板、快捷命令和其他用户配置保存在 WebView localStorage。
- Git 同步以 localStorage 为主数据源，仅在用户触发时读写仓库根目录的 `lazy-term-config.json`。
- 凭据保险库保存加密文档；启用主密码后使用 PBKDF2-SHA-256 派生密钥。
- 工作区模板和会话树使用 `credentialId` 引用凭据，不应包含明文密码、API Key、私钥正文或私钥口令。
- AI 助手的 API Key 由凭据保险库管理；AI 配置只保存服务地址、模型与凭据引用。

常见应用数据目录：

| 平台 | 路径 |
| --- | --- |
| Windows | `%APPDATA%/LazyTerm/` |
| macOS | `~/Library/Application Support/LazyTerm/` |
| Linux | `~/.config/LazyTerm/` |

## 常见问题

### 本地终端创建失败

确认配置的 Shell 存在。Windows 可检查 `powershell.exe`、`pwsh.exe` 或 Git Bash 路径，并尝试在设置中重新选择默认 Shell。

### SSH、Telnet 或远程桌面不断重连

检查主机、端口、网络、认证信息和远端服务状态。LazyTerm 只会自动重试被归类为可恢复的错误；认证失败、证书或主机密钥问题通常需要用户处理。

### Windows 下 RDP 或 VNC 无法构建

按 [Windows 开发环境](./docs/developer/development-setup-windows.md) 准备 FreeRDP、LibVNCClient、C++ 工具链和可选的 .NET sidecar 环境。

### SFTP 无法传输文件

确认 SSH 凭据有效、远端启用了 SFTP 子系统，并检查本地目录和远端目录的读写权限。

更多信息见 [故障排查](./docs/user/troubleshooting.md)。

## 贡献与支持

欢迎提交 Issue、Pull Request 和文档改进。参与前请阅读：

- [贡献指南](./CONTRIBUTING.md)
- [支持说明](./SUPPORT.md)
- [安全政策](./SECURITY.md)

报告问题时请提供 LazyTerm 版本、操作系统、连接类型、复现步骤和脱敏日志。不要上传密码、私钥、Token、真实服务器地址或包含个人信息的终端内容。

## 许可

LazyTerm 基于 [GNU General Public License v3.0 or later](./LICENSE) 开源。分发修改版或二进制版本时，需要遵守 GPL 并提供对应源代码。

默认 VNC 构建会链接 GPL-2.0-or-later 的 LibVNCClient；第三方组件、字体和随附二进制的许可说明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

Copyright (c) 2025-present LazyTerm Contributors

## 致谢

LazyTerm 建立在许多优秀项目之上，特别感谢 [Tauri](https://tauri.app/)、[React](https://react.dev/)、[xterm.js](https://xtermjs.org/)、[Zustand](https://zustand.docs.pmnd.rs/)、[russh](https://github.com/warp-tech/russh)、[FreeRDP](https://www.freerdp.com/)、[LibVNCServer / LibVNCClient](https://github.com/LibVNC/libvncserver)、[Radix UI](https://www.radix-ui.com/) 和 [shadcn/ui](https://ui.shadcn.com/)。

项目开发过程中也使用了 Codex、Copilot、CodeBuddy、Lingma、Antigravity 等开发辅助工具，以及 ChatGPT、Gemini、GLM、Claude、Kimi、豆包和 Qwen 等模型或平台。
