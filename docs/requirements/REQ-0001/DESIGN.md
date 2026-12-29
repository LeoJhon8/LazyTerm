# REQ-0001 · 技术设计

## B2 d1

以 main @ 90cbe603、r3 G1 和 2026-12-29 用户确认的 [B2 p1](./PROTOTYPE.md#b2-体验路径) 为依据。交付范围是桌面 Prototype 内的产品演示。按 FR-06 直接接入已确认场景，清空候选登记，保留后续批次的本地清单和工作区重载机制。无存储迁移、Rust、权限或发布流程变更。

| 需求与条款 | 入口与状态归属 | 失败、隔离与清理 |
| --- | --- | --- |
| FR-02/04/06/08 · PROTO-02 至 04 · UI-05/06/09/10 · LINK-10/12/13 · AC-10/12 | [ReviewBar](../../../src/prototype/review/ReviewBar.tsx) 直接提供工作区与设置、SSH 与 SFTP 两组。控制台关闭后再触发共享弹窗，终端按目标 ID 恢复焦点 | 只浏览无副作用，× 保留用户操作。切换环境或重置以文档重载销毁全部内存和定时器。普通刷新回到 ENV-02 |
| FR-04/08 · WORK-01 至 05 · LINK-02/07/09 · AC-13 | [场景操作](../../../src/prototype/review/workspace-actions.ts) 按当前侧栏设置展开会话树，通过共享模板启动器生成独立三面板标签。按标签 ID 复用，模板副本与示例分离 | 侧栏缺失提供布局入口。切换同侧模块不取消传输。创建失败沿用模板回滚。固定、模板和树只用原型内存 |
| BR-01/05 · CONN-01 至 04 · UI-07 · LINK-01/03/04/12 · AC-14 | 场景调用普通新建、快连事件，编辑走树节点。新建、快连、独立串口编辑共用原型设备列表。[启动入口](../../../src/prototype/session-launch.ts) 先判断协议，再使用原有启动器 | 未支持的四类仅保存、编辑和校验，不进入替换或建标签逻辑。连接器仍拒绝不支持的类型。SSH 拒绝和断线沿用 B1，退出本地进程由共享监督器处理 |
| BR-02/04/05 · TERM-01 至 03 · LINK-05/09 · AC-15 | 每个模拟连接独立持有[命令计时器](../../../src/prototype/shell.ts)。日志和 OSC 标记送入原 xterm 解析、通知及会话定位路径 | 仅正常结束输出完成标记，取消、断线和关闭时清理。系统通知仍走空服务，不接入真实 Shell |
| BR-01/04 · PROTO-01 · REL-01 · LINK-09/10/11/12/13 · AC-16 | 原型开发和分发用相同的 Vite 别名。共享界面设置仅装入内存背景图，通知用示例 ID 去重。[关于页](../../../src/prototype/AboutSettings.tsx) 由独立内存状态管理检查和进度 | 同一时间只有一次检查或下载。关闭页面保留下载，重新进入可取消。普通应用仍解析到原更新页和会话启动器。无真实设备、文件读取、下载或安装 |

## B2 G3

2026-12-29，Codex，Windows，main @ 90cbe603 上的 B2 d0 / d1 工作区。两者均为源码修订，无发布含义。

- **d0 入口对照**。供 SC-05 在本地开发服务复验。产品演示只显示 SSH 与 SFTP 场景，选择 REQ-0001 · B2 d0 后增加工作区与设置。仅对照场景入口，底层模拟服务与 d1 相同。p1 原始体验记录另见 [G2](./PROTOTYPE.md#b2-体验路径)。
- **d1 待验**。两组场景直接在产品演示提供。无 B2 候选。[d0 差异](./B2-d0.patch)只存于需求档案，不参与运行和分发。在包含完整 d1 文件的独立副本根目录执行 `git apply --ignore-space-change docs/requirements/REQ-0001/B2-d0.patch` 可恢复 d0。用 `git apply --reverse --ignore-space-change docs/requirements/REQ-0001/B2-d0.patch` 返回 d1。两者均从 `npm run tauri:dev:prototype` 启动，同时只运行一个实例。

| 范围 | 实际审查与检查 | 待人工核对 |
| --- | --- | --- |
| PROTO-02/03/04、WORK-01 至 05 · LINK-02/07/09/10 | 核对两组入口、当前标记、关闭后焦点和延迟打开表单、树所在侧栏、分屏启动和复用、模板回滚、SFTP 保留与重置 | 最小窗口、键盘和主题，视图切换、拖放取消、模板独立性和重载 |
| CONN-01 至 04、UI-07、TERM-01 至 03 · LINK-01/03/04/05 | 对照 SessionEntryDialogs、SessionModule、新建和快连的共享表单、各协议编辑、树内批量启动和本地复用。检查串口手填优先级、退出与重启、命令计时器、OSC 事件及应用内通知路径 | 六类表单逐项操作、输入法、发送目标、取消时序和断线恢复。图形会话在 B4 复核 |
| PROTO-01、REL-01、UI-09/10 · LINK-09/10/11/12/13 | 对照 Vite 与 TypeScript 的启动、关于页、背景服务别名。普通应用保留原系统选择、路径转换和取消处理。原型内置图不借用其他文件入口。检查模拟更新并发、重开取消、双语提示、文档和候选退出 | Windows 原生体验及普通应用对照。未核验分发产物及其他平台 |
| 编译检查 | 实际应用 d0 差异后执行 `tsc -p tsconfig.prototype.json --noEmit` 通过，并反向还原。d1 的 `tsc -p tsconfig.prototype.json --noEmit`、`tsc -p tsconfig.app.json --noEmit`、`tsc -p tsconfig.node.json --noEmit` 通过。无 Rust 或原生配置差异，未执行 Cargo 检查 | 类型检查不覆盖桌面实际操作。未执行构建、打包、截图或自动化测试 |

**G3 通过，交付 [B2 人工验收](./ACCEPTANCE.md#b2-d1)。** 迁移期间已运行的 Vite 曾报 `Failed to load url /src/prototype/review/entries.tsx`，旧别名指向已迁出的文件。最终 Vite 和 TypeScript 配置均直接指向新入口，已核对无残余引用。开发服务重启并恢复监听，界面实际操作待用户确认。

## B1 技术设计（历史）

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
