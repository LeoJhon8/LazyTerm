# REQ-0001 · B1 技术设计

依据 [r3](SPEC.md) 的 G1 和 [p1](PROTOTYPE.md) 的 G2，基于 main @ 6145396 及当前管理规范。只实施 B1。主责为 [PROTO-01 至 04](../../spec/prototype.md)。本需求交付物是隔离的桌面原型。复用正式应用的工作区和交互，真实 I/O 继续隔离。

| 条款 / 联动 / AC | 模块与契约 | 生命周期与边界 |
| --- | --- | --- |
| FR-01、BR-01/04、NFR-02 · PROTO-01、PLAT-01、REL-02 · LINK-11/12/13 · 01/08 | package.json → scripts/prototype-tauri.mjs → tauri.prototype.conf.json，Cargo.toml、build.rs 与 lib.rs 一起切换 feature | 独立标识和目录，禁用默认原生特性、真实命令及外部服务插件。窗口与主动剪贴板沿用原权限。旧产物只忽略，无迁移或删除。普通 Dev、安装版、移动和发布路径不变 |
| FR-01/02/06、NFR-03 · PROTO-02、CORE-07 · LINK-10/12/13 · 01/02/10 | vite.config.ts 和 tsconfig.prototype.json 对齐别名。src/prototype/main.tsx → review 下的入口、候选目录和 ReviewBar | 仅原型本地服务加载随源码提供的候选清单。编号和修订共同标识候选，双语说明列出场景和边界。冲突不选，空清单不阻断产品演示。保留评审修订供 SC-05 对比，待验版移除 B1 候选 |
| FR-03/05/07、BR-02/03 · PROTO-03、DATA-01 · LINK-09/10 · 03/07/11 | review/workspace.ts 只把目标编号与修订、环境放入一次性导航状态。storage.ts 在加载共享 store 前注入 ENV-02，ENV-01 由原界面初始化根节点 | 浏览与取消仅影响对话框。确认或重置后重载整个文档，立即消费标记，销毁旧 JS 上下文、回调与内存文件。无标记走默认。无效目标不改选，失败提供恢复入口 |
| FR-04/08、BR-05 · PROTO-04、WORK-01/03/05、CONN-02/03、TERM-01 · LINK-01/02/03/05 · 04/05/12 | review/ScenePicker.tsx 与 scenes.ts 从共享会话、分屏和标签状态按 ID 重新取目标。ConnectorFactory.ts 在当前模拟连接上发断线事件 | 正常与拒绝场景复用标签，重连保留输入。场景退出只移除标记。新建、快速连接、编辑的结果和手动命令不变 |
| FR-04/08、BR-01/02 · PROTO-04、SFTP-01/02 · LINK-07 · 06/12 | SftpSidebar.tsx 独立实现虚拟传输，filesystem.ts 以 host 隔离，复用 SFTP 面板状态 | 防止接触本地文件，活动传输禁止换目标。只在完成时写虚拟树，取消、折叠、退出标记各自保留原语义 |
| BR-01/04 · PROTO-01、SSH-05、PLAT-03 · LINK-04/06/08/09/12 · 08 | 联查 SessionTreeRow、connection-forms、ProxySettings、appProxy 以及存储、通知、更新、Git 和插件别名 | 只替换模式判断。保持真实凭据、后台会话、图形协议、AI、更新和代理行为不变，原型不能回退到这些服务 |
| NFR-01 · UI-01 至 07、09/10 · LINK-10/13 · 09 | 复用 p1 的 38px 底栏、公共弹窗、按钮、选择器、状态反馈、双语文案及焦点处理。同步双语入口与管理文档 | 按 UI-09 核对当前、待选、禁用、忙碌、错误、退出与组合状态。UI-08 真机及移动预览不在本批 |

## 交付次序与风险

先在本地开发修订复核 SC-05 的手动路径和集中入口差异，再将集中场景并入产品演示。开发修订和待验修订分别标记，前者不随原型分发。普通刷新和有意重置依赖 WebView 对一次性导航状态的保留，须在 Windows 人工核对。启动失败不恢复已丢弃的临时现场。其余协议和移动预览留待后续批次。

## G3 记录

2026-12-29，Codex，main @ 6145396 上的 REQ-0001 r3 工作区。d1 与 d2 是本批源码修订，未创建提交或发布版本。

- **d1 开发修订**保留 p1 的 SC-05 对比。产品演示使用手动路径，REQ-0001 · B1 · p1 预览开放集中入口。
- **d2 待验修订**为当前工作区。SC-01 至 04 已进入产品演示，[候选清单](../../../src/prototype/review/candidates.ts)为空。产品演示与本地预览共用一个工作区实现。
- [d1 源码差异](./B1-d1.patch)只记录上述两处差异，不由 Vite 或 Tauri 加载。在包含 d2 的单独源码副本根目录用 `git apply --ignore-space-change docs/requirements/REQ-0001/B1-d1.patch` 还原 d1，用 `git apply --reverse --ignore-space-change docs/requirements/REQ-0001/B1-d1.patch` 回到 d2。实际已依次应用、编译检查和还原。两者都从 `npm run tauri:dev:prototype` 启动。

| 执行项 | 审查或编译结果 | 仍需人工核对 |
| --- | --- | --- |
| PROTO-01、PLAT-01、REL-02 · LINK-04/06/08/09/11/12/13 | 核对四个命令、脚本、Vite、独立 TS 配置与原生入口。普通应用编译排除原型目录。原型只注册剪贴板插件与窗口权限，无真实协议命令。保留旧产物忽略规则。核对英文镜像、指南、索引和开发规范 | 实际权限、分发包内容、旧安装共存与普通 Dev 对照 |
| PROTO-02/03、UI-04/09/10 · LINK-09/10/12 | 审阅 d1 → d2 的场景入口、候选退出、开发服务限定、重载前后标记和失败反馈。核对常规标题、沉浸悬浮栏、关于页、底栏及双语文案 | WebView 重载、错误现场、键盘、焦点、主题和最小窗口 |
| PROTO-04、WORK、CONN、TERM、SFTP · LINK-01/02/03/05/07 | 审阅现有标签定位、失败重试、指定会话中断、自动替换连接器时的草稿和传输目标。手动路径保留，虚拟传输只在完成时更新对应主机 | SC-01 至 04 实际反馈、取消时序与跨主机隔离 |
| d1 和 d2 前端 | 分别执行 `tsc -p tsconfig.prototype.json --noEmit`、`tsc -p tsconfig.app.json --noEmit`、`tsc -p tsconfig.node.json --noEmit`，全部通过 | 编译不覆盖界面操作和产物内容 |
| 共用原生代码 | 以原型配置和独立目标目录执行 `cargo check --manifest-path src-tauri/Cargo.toml --no-default-features --features prototype`，通过。清除临时环境变量，执行普通 `cargo check --manifest-path src-tauri/Cargo.toml`，通过 | 仅 Windows 本地编译检查，未安装或运行待验版 |

**B1 G3 通过，移交[人工验收单](./ACCEPTANCE.md)。** 无已知编译阻断。未执行构建、打包、自动化测试或截图。异常条件与分发产物不足的验收项在 G4 单独标记，未代签通过。
