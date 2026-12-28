# Linux Agent

> **简体中文** · [English](../en/developer/linux-agent.md) · [SSH-05](../spec/connections.md#ssh-05) · [协作设计](./ssh-session-collaboration.md#agent)

在远端 Linux 交互终端中运行 `lazyterm-agent`，让新 Shell 和它的前台任务拥有独立的伪终端（PTY）。SSH 断开后，可在同一主机、同一网络命名空间、同一系统账号下重新附着。已经启动的普通 SSH 任务不能移入。桌面与 Android 可从[后台模式菜单](../user/features.md#ssh-后台模式与后台会话)显式调用，客户端不会自动安装。

## 客户端安装

1. 已连接 SSH 后，在标签菜单中打开后台模式，默认选中 LazyTerm Agent。若需部署，点击「安装内置 Agent…」。客户端只读检查 Linux 架构、账号、路径和原文件 SHA-256。
2. 核对主机、用户、目标路径和内置文件摘要。只有点击「确认安装」或「确认替换」才会通过当前 SSH 连接上传，无需网关、外网或 sudo。取消不会写入。应用升级不会更新远端文件。
3. 客户端重新检查目标，在 `$HOME/.local/bin` 内创建临时文件，校验 SHA-256 和 `--client list`，再安装为当前用户可执行的 `lazyterm-agent`。已有进程继续使用原版本。成功后刷新列表，自行选择创建或恢复。超时或掉线后先重新检查文件摘要和列表。

远端需要允许 SSH exec、POSIX `sh`、`sha256sum`、`mktemp`、支持 `-T` 的 `ln` 和 `mv` 等基本工具，且能执行用户目录的程序并读取 `/proc/net/unix`。`.local`、`bin` 和目标文件均不能是符号链接。架构按 `uname -m` 选择，32 位 ARM 还要从 `/proc/cpuinfo` 识别硬浮点能力。受限环境可由管理员预部署。

客户端优先查找 `$HOME/.local/bin/lazyterm-agent`，其次使用远端非交互 Shell 的 `PATH`。选中 Agent 或在 SSH 配置上获取后台会话列表时，经认证 SSH 的独立通道执行 `--client list`，协议首行为 `LAZYTERM_AGENT_V1`。旧版仅支持命令行，需先替换。确认后客户端通过新 SSH 连接申请 PTY，执行 `--client new [name]` 或 `--client attach <id>`，核对就绪 ID 后开放输入。客户端模式下退出码 42 表示分离，0 表示 Shell 已退出。普通命令行的退出语义不变。

## 版本与兼容性

在远端运行 `lazyterm-agent --version` 可查看命令行实际调用的版本。客户端优先使用用户目录下的文件，可用 `"$HOME/.local/bin/lazyterm-agent" --version` 核对。这个版本属于当前可执行文件，已运行的宿主继续使用启动时的代码。

从 0.1.0 开始，`--client list` 在协议首行后追加 `VERSION x.y.z`，即使没有会话也会上报。旧客户端忽略此行。旧程序未报告版本时，客户端标记为未知，不影响已有的 V1 兼容能力。版本比较复用列表请求，按三段数字逐段比较。仅在内置版本较新时提示更新。安装时校验临时文件的摘要、协议标识和预期版本。

## 三种架构的独立包

手动运行 [Package Linux Agent](../../.github/workflows/linux-agent.yml)，解开构件 ZIP 后按**远端主机**选包。每包包含可执行文件、对应 Agent 源码与依赖锁、目标架构、文件摘要和许可证，另附压缩包 SHA-256。工作流不发布 Release。

| 主机用户空间 | 构件后缀 | Rust 目标 |
| --- | --- | --- |
| 64 位 ARM Linux | `arm64` | `aarch64-unknown-linux-musl` |
| 32 位 ARMv7 Linux 硬浮点 | `armv7hf` | `armv7-unknown-linux-musleabihf` |
| x86-64 Linux | `x86_64` | `x86_64-unknown-linux-musl` |

在 Linux 主机确认来源后，在空目录内操作。下面以 ARM64 为例，ARMv7 请将文件名中的 `arm64` 换成 `armv7hf`，x86-64 换成 `x86_64`。安装会替换当前用户目录下的同名可执行文件。已运行的宿主继续使用旧版本，直到任务结束。

```sh
sha256sum -c lazyterm-agent-linux-arm64.tar.gz.sha256
tar -xzf lazyterm-agent-linux-arm64.tar.gz
install -Dm755 lazyterm-agent "$HOME/.local/bin/lazyterm-agent"
"$HOME/.local/bin/lazyterm-agent" --client list
```

在 Windows PowerShell 7.3+ 中使用 rustup 安装的 Rust 工具链，从仓库根目录制作三份独立包并刷新内置文件。

```powershell
rustup target add aarch64-unknown-linux-musl armv7-unknown-linux-musleabihf x86_64-unknown-linux-musl
.\scripts\package-linux-agent.ps1
```

独立包和校验文件位于 `agent/target/packages/`。脚本使用 `rust-lld` 交叉链接。更新 Agent 后，将 [内置文件及摘要](../../src-tauri/native/linux-agent/) 与源码一同维护。桌面与 Android 通过 `include_bytes!` 嵌入，缺少任一架构则无法编译。


## 命名与恢复

执行 `lazyterm-agent new codex-api` 可创建名为 `codex-api` 的后台会话。也可不指定名称。`list` 显示 ID 与可选名称，`attach <id>` 始终使用原 ID。相同账号和网络命名空间内，名称区分大小写，限 1–128 位英文字母、数字、连字符或下划线。分离后保留名称，宿主退出后释放。名称可见于 `/proc/net/unix`，勿包含敏感信息。

客户端协议保留 V1 的独立 ID 行，另可返回 `NAME <id> <name>` 和 `INFO <id> <创建时间> <最近活动时间> <附着数>`。时间为 Unix 秒，活动包括 PTY 输入和输出。旧宿主缺失的状态显示为未知。

- `lazyterm-agent new-detached [name]` 无需交互终端，创建一个 80 列、24 行的后台 Shell，返回 `LAZYTERM_CREATED <id>`。会话树使用此命令，标签内创建仍用 `new`。
- `lazyterm-agent attach <id> --takeover` 允许分离已有客户端。LazyTerm 沿用 tmux 的接管设置，默认关闭。原端收到分离状态，任务继续。固定标签仅在同一 SSH 目标和路径按原 ID 恢复。
- `lazyterm-agent rename <id> <name>` 可为运行中的会话设置或更改名称，返回 `LAZYTERM_RENAMED <id> <name>`。宿主校验同一 UID 和名称格式，取得新名称后才释放旧名称。冲突时原名称、PTY 和附着状态不变。旧宿主不支持此操作，替换程序只影响后续新建的会话。
- `lazyterm-agent kill <id>` 立即结束对应 PTY 的前台进程组和 Shell，成功返回 `LAZYTERM_ENDED <id>`。客户端会先确认。已自行脱离终端的进程可能继续运行。
- 新宿主在内存中跟踪最多 200 行、512 列的屏幕和 500 行滚动历史。重新附着时恢复文本历史和当前画面，向前台进程组发送 `SIGWINCH`。不写历史文件，不回放原始控制序列。旧宿主无法通过更换文件获得这些能力。

## 源码安装与命令行使用

在获准的 Linux 主机上，从 LazyTerm 仓库根目录执行。需要 Rust 1.85 或以上、Cargo、系统链接器及 libc 开发文件。安装到当前用户目录，无需 root。也可由管理员在兼容环境编译后分发单个可执行文件。

```sh
cargo install --locked --path ./agent --root "$HOME/.local"
"$HOME/.local/bin/lazyterm-agent" new
```

1. 记下启动时显示的 16 位十六进制会话 ID。在新 Shell 中进入工作目录，启动 Codex 或其他交互程序。Shell 沿用发起目录和环境，使用 `$SHELL -i`，未配置时使用 `/bin/sh -i`。
2. 按 **Ctrl+]** 分离并返回原终端。Agent 保留远端任务。也可以在 SSH 意外断线后重新登录。
3. 在同一账号的交互式 SSH 终端中执行以下命令。将示例 ID 替换为实际值。`list` 通过 `/proc/net/unix` 查找候选标识，受限环境可直接按已知 ID 附着。

```sh
"$HOME/.local/bin/lazyterm-agent" list
"$HOME/.local/bin/lazyterm-agent" attach 0123456789abcdef
```

4. 需要结束时，先按程序自己的方式退出前台任务，再在托管的 Shell 中执行 `exit`。确认所有会话已结束后，如需卸载，可执行 `cargo uninstall --root "$HOME/.local" lazyterm-agent`。删除程序文件不会退出正在运行的实例。

## 使用边界

| 现象 | 原因与处理 |
| --- | --- |
| `session is already attached` | 同一会话只允许一个终端。请先在原端分离，或确认允许接管。网络异常后需等服务器实际关闭旧连接 |
| `session control unavailable` | 结束或改名失败时，客户端在原 SSH 连接上只读核对 ID。缺少 `INFO` 可能是旧宿主或暂时无法读取状态。要结束旧会话，回到原会话或按 ID 恢复，保存工作并退出前台程序，在托管 Shell 中执行 `exit`。替换文件不会升级已启动的宿主 |
| `session not found or already ended` | 核对主机、命名空间、账号和 ID。Shell 已结束、主机重启或系统注销策略清理进程后无法找回。Agent 不会新建同名会话 |
| 提示需要交互终端或出现 `ENOTTY` | 在带 PTY 的前台 SSH 终端运行。远程执行命令时可用 `ssh -t` 请求终端 |
| 恢复时没有旧画面 | 旧宿主没有画面恢复。新版受屏幕尺寸和程序重绘能力限制，普通 Shell 可用 Ctrl+L 刷新 |

**信任边界是 Linux 系统账号。** 同账号的其他进程可以发现、附着、接管和结束会话，ID 不能用作密码。不要在多人共用账号下运行含个人凭据的任务。原 SSH 提供的临时转发、认证代理等资源可能随 SSH 断开而失效。主机必须允许进程在注销后存活。此版本不支持跨账号移交、网关回连、终端录像或跨主机重启恢复。

## 仓库与实现

[agent/](../../agent/) 随 LazyTerm 同仓管理与审查。单独的 Cargo 清单和锁文件用于隔离 Linux 依赖，无需 Tauri、WebView 或桌面依赖。发布随主项目管理。Prototype 与 iOS 不内置 Agent。

- [前台](../../agent/src/linux/client.rs) 管理原始终端模式、窗口尺寸、分离和信号处理。[宿主](../../agent/src/linux/host.rs) 与原 SSH 终端分离，持有 PTY 主端并监视 Shell 退出。
- [本地协议](../../agent/src/linux/mod.rs) 使用 Linux 抽象 Unix socket、`SOCK_SEQPACKET` 和双向 `SO_PEERCRED` 用户校验。名称用于定位，网络端口和网关均不参与。管理请求使用单独的同用户套接字。实时输入输出各暂存一帧，恢复时按帧发送有限的屏幕快照。会话结束时内核释放 socket 名称。
- 在 Windows 的 PowerShell 中，已安装 Rust 及 `x86_64-unknown-linux-gnu` 目标时，可在仓库根目录做交叉编译检查。此检查不运行 Linux 程序。

```powershell
cargo check --manifest-path .\agent\Cargo.toml --locked --target x86_64-unknown-linux-gnu
```
