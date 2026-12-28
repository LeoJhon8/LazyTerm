# LazyTerm Prototype

> **简体中文** | [English](./en/prototype.md) · [文档](./README.md) · [原型规格](./spec/prototype.md) · [评审流程](./process/prototype.md)

## 启动桌面原型

准备好项目的 Node.js、npm、Rust、Tauri 和 Windows WebView2 环境后，在仓库根目录运行以下命令。

```powershell
npm run tauri:dev:prototype
```

默认进入「产品演示 · 日常开发」。底栏始终显示模式、环境和内存提示。**只使用示例数据，请勿输入真实凭据。** 所有地址都在本地模拟。窗口操作和用户主动复制、粘贴仍使用桌面宿主。

## 体验 B1

| 入口 | 操作与结果 |
| --- | --- |
| 体验场景 → SC-01 | 打开 `web.demo`，尝试 `help`、`ls -la`、`cat README.txt`。再次触发定位原场景标签 |
| SC-02 | 打开 `auth-failed.demo`，观察认证失败。可主动重试或关闭 |
| SC-03 | 选择已连接的 SSH 会话，模拟一次断线。观察自动恢复和未提交输入，关闭标签会停止恢复 |
| SC-04 | 选择 `web.demo` 或 `database.demo`，在 SFTP 侧栏双击进入 `uploads`，主动上传示例文件。完成后在同主机运行 `cat ~/uploads/sample-upload.txt`。同名示例再次上传会覆盖虚拟内容。切到下载并勾选文件，下载不会写入本机 |

仅浏览场景不执行操作。底栏的 × 退出场景标记，保留会话和文件。折叠 SFTP 不停止传输。可在面板取消，完成或取消前不能更换传输目标。手动路径仍可从会话树、右键菜单和终端命令 `demo-disconnect` 进入。支持模拟本地终端、分屏、搜索和快捷命令。Shell 使用英文示例输出，支持历史、退格、Ctrl+C、Ctrl+L 和多行粘贴，不执行真实程序、管道或重定向，路径不支持空格。

点击底栏 **LazyTerm Prototype** 打开「模式与环境」。ENV-01 只有欢迎页和根目录，ENV-02 提供三台模拟主机。选择新环境或需求后先核对来源、目标与临时数据影响。Esc 取消，确认后会话、任务、设置和虚拟改动全部清空。**重置会立即清空临时数据**，保留当前有效模式、修订和环境。普通刷新和重启回到产品演示 ENV-02。

## 需求预览和分发

仅本地原型开发服务加载[候选清单](../src/prototype/review/candidates.ts)。每项关联 REQ、修订、双语名称、场景与限制。候选专属模块可在选中后通过 `activate` 延迟加载。预览时底栏显示编号和修订，在「模式与环境」中可返回产品演示。B1 集中场景已移入产品演示，当前无候选，预览禁用。其他协议、AI、真实 Git、导入导出、更新和移动预览不在 B1 范围内。

| 命令 | 用途 |
| --- | --- |
| `npm run dev:prototype` | 仅前端开发服务，端口 5174，完整窗口和剪贴板依赖宿主 |
| `npm run tauri:dev:prototype` | 本地桌面原型和需求评审 |
| `npm run build:prototype` | 显式生成产品演示前端至 `dist-prototype/` |
| `npm run tauri:build:prototype` | 显式打包独立桌面原型，安装包在 `src-tauri/target-prototype/release/bundle/` |

分发程序为 `lazyterm-prototype`，应用标识为 `com.lazy.term.prototype`。首次 Windows 打包可能需要下载 WiX 或 NSIS。分发不加载候选，不更新正式版本号。旧 Demo 命令已移除，已有安装和产物保留。

## 维护

[Vite](../vite.config.ts) 将共享入口切换到 [src/prototype](../src/prototype/main.tsx)，替换连接器、虚拟 SFTP、内存 `appStorage` 和外部服务。新持久化入口也要通过此接口。正式 SFTP 改动需核对独立侧栏。同步维护 TypeScript 路径与 [Tauri 配置](../src-tauri/tauri.prototype.conf.json)。Rust 使用 `--no-default-features --features prototype`，不需要 FreeRDP、LibVNCClient 或 RDP sidecar。原型不注册协议命令或文件、HTTP、通知等插件，asset scope 为空，CSP 不允许 asset URL。

遵守[验证约定](../AGENTS.md#验证约定)。使用 `tsc -p tsconfig.prototype.json --noEmit` 和 `cargo check`。检查原型 Rust 时只在当前进程将 `TAURI_CONFIG` 设为原型配置 JSON，将 `CARGO_TARGET_DIR` 指向原型目录，结束后恢复。打包不作为默认验证。
