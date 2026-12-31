# REQ-0001 · 技术设计

## B5 d1

依据 [G1 r3](./SPEC.md)、[B5 p1 G2](./PROTOTYPE.md#b5-g2-记录) 和 [PROTO-01 至 07](../../spec/prototype.md)，沿用 L3。2026-12-31，main @ `38f678b` 加 B3、B4 已验收工作区。交付对象是桌面 LazyTerm Prototype 的产品演示，普通开发版、安装版和移动应用的入口、协议与平台能力保持原样。默认桌面 ENV-02，按需建连。

### B5 实现与边界

| 条款与联动 | 入口、数据与生命周期 | 失败与隔离 |
| --- | --- | --- |
| FR-01 至 08、NFR-02 · PROTO-01 至 04 · LINK-09/12 | [控制台](../../../src/prototype/review/ReviewBar.tsx)、[工作区](../../../src/prototype/review/workspace.ts) 与[环境](../../../src/prototype/environment.ts)共用七项桌面预置和五个分组。ENV-05/07 在样例存储初始化后返回目标会话 ID。仅在确认后将模式修订、平台、尺寸、环境一次性传给重载，读取即移除 | [候选清单](../../../src/prototype/review/candidates.ts)已移除本批条目，保留本地清单加载与不可用提示。无效平台、修订或环境禁止静默改选，清理后失败可重试或返回。独立文档生命周期隔离内存、事件和未完成任务，重启无迁移 |
| FR-09、NFR-01/03 · PROTO-07、UI-08、PLAT-01/02 · LINK-01/02/10/11 | [Vite](../../../vite.config.ts) 和[原型类型路径](../../../tsconfig.prototype.json)将平台与窗口适配限制在原型。[移动外框](../../../src/prototype/review/edge/DeviceStage.tsx)内同源文档运行[共享入口](../../../src/main.tsx)与 MobileAppShell。只在子视口准备移动数据，使用明确的平台标识。尺寸、缩放和键盘占位不替换子文档，保留输入与焦点 | 等移动壳层挂载后启用外框操作。监听会话数、语言与主题，子文档退出后解除订阅。Android 转发键盘可见状态和应用内返回。原生窗口由外框管理，预览不新增 WebView、IPC、文件、设备或系统权限。未验证真机输入法、触控、安全区、系统返回、后台、权限和性能 |
| FR-07/08、BR-01 至 05 · CONN-03、CORE-05、PROTO-05 至 07 · LINK-03/04/07/08/09 | [组合异常](../../../src/prototype/review/edge/failures.ts)按 ID 重定位目标。[模拟连接器](../../../src/prototype/ConnectorFactory.ts)在传输阶段报告可重试超时，自动替换才继承。沿用连接监督器、保险库、SSH 登录、[等待弹窗](../../../src/components/dialogs/PendingDialogs.tsx)和逐条授权。独立 SFTP 队列只触及内存文件 | 加锁请求防重入，退出使迟到的排队请求失效。切换分组不取消任务，明确退出只解除故障并取消场景上传。手动重试丢弃原故障，关闭注销重连和旧授权，其他任务独立。保留代理和信任规则，未接入真实协议、凭据或模型 |
| FR-06 至 08、BR-02/05 · WORK-01 至 05、TERM-03、PROTO-07 · LINK-02/03/05/10 | [密集工作区](../../../src/prototype/review/edge/dense.ts)按区域与服务生成树，复用会话启动、模板、焦点和通知中心。日志以连接对象和会话 ID 双重定位，输出后重画未提交的输入。通知复用稳定 ID，在容量上限附近逐条读取最新列表 | 定位复用现有目标。暂停、断线、关闭、连接更换和页面退出释放输出定时器与订阅。重建使用新连接。只调用原型的应用内通知适配。预置载入失败走工作区恢复入口 |

### B5 G3

2026-12-31，Codex，Windows，main @ `38f678b` 加当前工作区。**SC-05 版本对照**使用 [B5-p1.patch](./B5-p1.patch)。p1 无独立提交，差异只覆盖从 B5 d1 还原到确认时 p1 的源码、目录和入口配置，不进入应用。若需复验 p1，在含全部工作区文件的独立 d1 副本中执行以下命令。当前 d1 直接从产品演示验收。两个版本分时使用 5174 端口。

```powershell
git apply --check --ignore-space-change docs/requirements/REQ-0001/B5-p1.patch
git apply --ignore-space-change docs/requirements/REQ-0001/B5-p1.patch
npm run tauri:dev:prototype
```

| 检查范围 | 实际审查与结论 | 人工验收 |
| --- | --- | --- |
| PROTO-01 至 04/07 · LINK-09/11/12 | 核对普通应用、原型开发与分发的 Vite 分支、相对入口、内存存储、一次性预置、无候选状态、旧修订拒绝与重置。只有本地开发加载候选，B5 已退出清单。应用标识、CSP、插件与 Rust 未改 | BD-04、RG-08。普通应用对照和分发包未实测 |
| UI-05 至 10、PLAT-01/02 · LINK-01/02/10/11 | 沿平台别名检查共享壳层、会话创建、快连、编辑、导航、设置、视口尺寸、键盘事件、焦点和回退。保留三类表单各自提交结果。移动端仅 SSH，未改变桌面响应式判断。核对双语说明、禁用、取消、加载失败、主题变量与面板滚动 | FT-24/25、BD-04、UI-05。最小尺寸、输入与主题待用户体验 |
| CONN-03、CORE-05、AI-04 · LINK-03/04/07/08 | 追踪首次超时、自动重连、手动替换、同名实例、关闭注销、加锁与待处理顺序、冲突按任务定位、接管绑定旧连接及停止。代理与认证沿用 B3，SFTP 为独立模拟侧栏，AI 仅使用内置回复 | FT-26、EX-10 至 12。并发时序、错误与恢复待验 |
| WORK、TERM、DESK、DATA · LINK-01 至 10 | 核对多级树、模板与标签、输出暂停和清理、通知去重与目标、历史及群发过滤。复查七环境、九模块和前四批入口。图形、Telnet、串口、虚拟 Git 和备份沿用既有模拟，平台适配只影响预览视口。中英文说明、入口和联动清单已同步。未调整流程规则，LINK-13 无改动 | FT-27、BD-05、RG-09 至 11。首版回归待验 |
| 编译与差异 | 分别执行 `node .\node_modules\typescript\bin\tsc -p tsconfig.prototype.json --noEmit`、`-p tsconfig.app.json --noEmit`、`-p tsconfig.node.json --noEmit`，均退出 0。迁移期间开发服务短暂找不到尚未移动到位的模块，文件就位后 Vite 已重启并恢复热更新。`git diff --check` 通过，仅有既有 WorkspaceScenes.tsx 换行提示。上方补丁只执行了只读适用性检查，通过 | 未应用补丁，未构建、运行测试或截图。未修改 Rust、Cargo 或 Tauri 配置，未运行 Rust 检查。桌面交互、打包与真机表现未由 AI 验证 |

**G3 通过。** 审查及适用编译检查未发现阻断项。2026-12-31 用户确认 B5 d1 整批验收通过，见 [G4 记录](./ACCEPTANCE.md#b5-用户结果与复验)。

## B4 d1

按 [G1 r3](./SPEC.md) 和 [G2 p1](./PROTOTYPE.md#b4-体验路径) 推进 L3。基线为 main @ `38f678b` 加已验收的 B3 d1 工作区。交付对象是 LazyTerm Prototype 的产品演示，普通应用继续使用原有协议与服务。保留先前环境、默认 ENV-02、按需连接与确认清空规则。无新权限、IPC、持久化格式、迁移或平台依赖。

| 需求 / 条款 / 联动 | 入口与状态 | 失败、清理与边界 |
| --- | --- | --- |
| FR-02/03/05/06/07 · PROTO-01 至 04 · LINK-02/09 至 12 | [工作区](../../../src/prototype/review/workspace.ts)、[环境初始化](../../../src/prototype/environment.ts)及[场景页](../../../src/prototype/review/remote/RemoteScenes.tsx)直接提供两套环境和第四组场景。沿用底栏标记、弹窗让位和键盘焦点 | 候选清单移除 B4，旧预置不能静默降级。取消保留现场，重置与确认切换重载并丢弃内存操作。ENV-04 打开三种会话，ENV-06 打开双 SSH 和助手 |
| FR-04/08 · PROTO-04/06 · LINK-01 至 03、05 | [共享启动](../../../src/lib/session-launch.ts)保留新建、快连、编辑、树与工作区模板的提交规则。[原型工厂](../../../src/prototype/ConnectorFactory.ts)按协议创建独立的内存连接，使用既有 tabs 和连接监督器 | 拒绝与设备占用终止，连接中断按既有策略恢复。更换连接解绑旧资源。断线动作重新核对目标。历史和快捷命令仅发给在线字符会话 |
| SC-16/17 · DESK-01 至 03、CONN-02/03、TERM-01 · LINK-03/05/06 | [图形连接](../../../src/prototype/remote/desktop.ts)向共享视图发送内存画布首帧与输入区域。Telnet 在连接后进行示例登录，串口表单和独立编辑器共用 [端口及字符流](../../../src/prototype/remote/stream.ts) | 不创建原生窗口，不向宿主发布剪贴板内容。重连和关闭丢弃旧帧回调、输入与计时器。端口首扫只消费一次异常，刷新保留手填设备名 |
| SC-18/19 · AI-01 至 04、BR-01 至 05 · LINK-04/05/08/09 | [助手](../../../src/prototype/assistant.ts)仅提供内存预置回复和固定模拟动作。共用配置、保险库、流式解析、代码插入、接管与终端桥接 | 请求失败不回退到网络。停止清理计时器，回复绑定原消息。批准动作只到原会话与连接，拒绝、手动输入、断线和替换终止授权。不调用本机 Shell、文件或真实模型 |

### B4 G3

2026-12-31，Codex，Windows，main @ `38f678b` 加当前工作区。**SC-05 版本对照**使用确认时的 p1 和移除候选后的 d1。p1 尚无单独提交，保留 [B4-p1.patch](./B4-p1.patch)，其中仅包含从 d1 还原 p1 的源码与入口配置差异，不参与应用加载与分发。在包含 d1 全部文件的独立副本（包括尚未提交的源文件）中运行以下 PowerShell 命令。原 d1 工作区无需切换或覆盖。分别启动两个版本，避免同时占用 5174 端口。

```powershell
git apply --check --ignore-space-change docs/requirements/REQ-0001/B4-p1.patch
git apply --ignore-space-change docs/requirements/REQ-0001/B4-p1.patch
npm run tauri:dev:prototype
```

| 审查依据 | 核对结果 | 交用户复核 |
| --- | --- | --- |
| PROTO-01 至 04 · LINK-02/09 至 12 | 核对 Vite 与 TypeScript 对工作区启动、连接工厂、存储和插件的解析。默认 ENV-02，五个环境与四组场景使用同一底栏。候选清单不再登记 B4。取消保留现场，重置按当前模式及环境重载。复核中英文标题、退出和禁用提示 | FT-17、UI-04、RG-06/07。桌面尺寸、键盘、主题、候选与分发差异待实机确认 |
| PROTO-04/06 · LINK-01 至 03、05 | 对照 SessionEntryDialogs、SessionModule、QuickConnectDialog、SerialConnectDialog、模板和 tabs。移除仅允许两类协议启动的旧别名。六类会话仍区分新建、快连与编辑。核对手填串口名优先、设备忙与连接拒绝不重试、断线重新建连和关闭时取消延迟。历史及快捷命令按在线状态和字符协议共同过滤 | FT-19/20、EX-07、BD-03。登录、回显和群发只使用样例 |
| DESK-01 至 03 · LINK-03/06 | 对照 PaneView、RemoteDesktopViewClass、VncViewClass 和 RDP 标签菜单。图形连接仅提供画布帧，输入区域与整帧区分，VNC 只看限制由原视图执行。断线停止输出，关闭、替换时释放定时器与画布 | FT-18、EX-06。未验证真实桌面、原生宿主、远端剪贴板及性能 |
| AI-01 至 04 · LINK-04/05/08/09 | 模型路径经原型 HTTP 替代服务，只接受内置示例地址。核对消息 ID、流式取消和重新生成、原目标多行预览、两种 Shell 的初始化、权限选择和授权等待。终端输入通知共享接管服务。旧连接替换或断开时停止，固定动作只回显主机名 | FT-21 至 23、EX-08/09。真实模型、外部命令及非模拟环境不在此批范围 |
| PROTO-05 · LINK-04/07/11/12/13 | ENV-03 和 ENV-06 复用 SSH 分屏初始化，仅前者开启日志与 SFTP。代理、登录、后台会话、文件传输与虚拟仓库继续沿用 B3。普通应用、移动入口、Rust、Tauri 权限、依赖和发布方式保持原状 | RG-07。移动预览留在 B5，其他平台及安装包未验证 |
| 编译与差异 | p1 源码迁移前执行 `tsc -p tsconfig.prototype.json --noEmit` 通过。d1 的 `tsc -p tsconfig.prototype.json --noEmit`、`tsc -p tsconfig.app.json --noEmit`、`tsc -p tsconfig.node.json --noEmit` 均通过。审查工作区和新增文件，`git diff --check` 与 p1 补丁可应用性检查通过。Git 提示 WorkspaceScenes.tsx 的行尾转换 | 迁移期间开发服务曾短暂找不到移动中的模块，配置变更后 Vite 已重新启动。未执行 Cargo、构建、测试代码、截图或人工交互验证 |

**G3 通过。** 代码审查和编译未发现阻断项。交付 [B4 d1 人工验收单](./ACCEPTANCE.md#b4-d1)，2026-12-31 用户已整批验收通过，见 [G4 记录](./ACCEPTANCE.md#b4-用户结果与复验)。

## B3 d1

依据 [r3](./SPEC.md)、[p1 确认](./PROTOTYPE.md#b3-体验路径) 和 [PROTO-01 至 05](../../spec/prototype.md)。沿用 L3。基线 main @ 38f678b 已包含独立可复验的 B3 p1，直接作为 SC-05 开发对照，无需另存补丁。交付物是 LazyTerm Prototype 的产品演示，保留普通应用、移动端和宿主权限。

| 条款 / 影响 / AC | 接口与状态归属 | 清理与边界 |
| --- | --- | --- |
| FR-02 至 08、PROTO-01 至 04 · LINK-02/10/11/12 · AC-02/03/07/10/11/12 | [工作区](../../../src/prototype/review/workspace.ts)先消费一次性选择，再注入内存配置并加载[环境](../../../src/prototype/environment.ts)。三组场景直接可用。清单只留本地需求扩展能力 | ENV-01 空树，ENV-02 不连接，仅 ENV-03 开分屏。重载丢弃任务和全部样例修改。无效旧修订走恢复提示 |
| PROTO-05、SSH-01/02/04、PLAT-03 · LINK-01/03/04/09 · AC-17 | [模拟连接器](../../../src/prototype/ConnectorFactory.ts)调用[登录逻辑](../../../src/prototype/ssh.ts)，复用口令请求、路径解析、信任设置、错误分类和连接监督。应用代理使用独立偏好 | 关闭中止请求，取消终止重试。检查跳板与代理路径，不回落直连。模拟数据不进入普通应用 |
| SSH-03/05、TERM-01 · LINK-02/04/05 · AC-18 | [实例状态](../../../src/prototype/background-sessions.ts)按实现、实例 ID 与标签会话 ID 关联，连接器只在绑定的终端恢复目录和历史。SC-13 保留集中模拟创建流程 | 单目标。取消检测或安装清理计时器。分离和关闭保留实例，确认结束或退出移除实例。无真实进程托管 |
| SFTP-01 至 03 · LINK-04/07/10 · AC-19 | [传输队列](../../../src/prototype/transfers.ts)独立于侧栏，SC-04、14 和手动路径共享虚拟树、进度及冲突弹窗。按任务与请求 ID 路由决策 | 折叠继续，任一任务未结束即保护目标。按文件提交。取消、失败和超时清理计时器及对应请求。不使用系统文件 |
| VAULT-01/02、DATA-01 至 03 · LINK-01/09/12 · AC-20/21 | [数据入口](../../../src/prototype/review/operations/Data.tsx)复用内存保险库、备份校验与 Git 白名单。虚拟仓库区分本地文件和推送版本，原型文件适配只允许单个虚拟路径 | 校验先于应用。仓库更新与导入结果分列。导入成功重新加载内存配置并清理模拟连接，避免整页刷新丢失现场。无系统仓库或网络回退 |

## B3 G3

2026-12-31，Codex，Windows。**SC-05 版本对照**使用现有提交 `38f678b` 的独立副本和当前 main 上的 B3 d1 工作区，均从 `npm run tauri:dev:prototype` 启动，分别体验。对照版本在[需求预览](./PROTOTYPE.md#b3-体验路径)选择 B3 p1 才能加载五个场景及 ENV-03。d1 的[产品演示](../../prototype.md#运维与数据)直接提供这组入口，无重复候选。对照不需改写待验工作区。

| 审查范围 | 实际核对与处理 | 待人工确认 |
| --- | --- | --- |
| PROTO-01 至 04 · LINK-02/10/11/12/13 | 对比清单、一次性环境选择、存储初始化顺序、分屏与焦点、三组场景的退出和重置。已移除候选专属模块注册与环境特判，保留本地预览扩展和加载失败恢复。复核 Vite、TypeScript、Tauri 隔离配置及中英文入口 | 默认 ENV-02、ENV-01 空树、ENV-03 双终端与侧栏，取消切换、重载、窗口及主题。未验证打包产物和移动端 |
| PROTO-05 · SSH-01 至 05 · LINK-01/03/04/05 | 对照树、快连、编辑及原型连接器。未改三种表单提交结果。核对登录队列关闭中止、自动恢复时的原路由、失效代理与跳板凭据、密钥更新失败。检测失败分开记录，分离保留 ID，重连按原会话恢复，确认结束只操作目标实例 | FT-12 至 15、EX-04。真实 Agent、系统密钥和网络不在范围。图形会话与 AI 接管保持原状（LINK-06/08） |
| SFTP-01 至 03 · LINK-07/10/12 | 复核 SessionModule、TabBar、SC-04 和 SC-14 共同进入独立侧栏。移除旧单任务定时器，按主机和路由切换目录状态。审阅任务 ID、请求 ID、超时、取消、下载覆盖复核与同机文件提交。折叠不卸载队列 | FT-16、EX-05、UI-03。真实文件系统、权限和符号链接不在范围 |
| VAULT-01/02、DATA-01 至 03 · LINK-04/09/12 | 检查共享保险库、配置恢复与 Git 白名单的内存存储路径。只允许已选虚拟仓库配置文件。核对备份校验、清空范围、同步与推送分离、拉取后校验失败保留连接、成功刷新和锁定提示。未改普通应用配置与协议 | DT-03 至 05、RG-04/05。核对错误密码、取消和跨环境隔离 |
| 编译和差异 | 在干净的 `38f678b` 对照版本执行 `tsc -p tsconfig.prototype.json --noEmit` 通过。d1 最终版分别执行 `tsc -p tsconfig.prototype.json --noEmit`、`tsc -p tsconfig.app.json --noEmit` 和 `tsc -p tsconfig.node.json --noEmit` 均通过。审阅工作区及新增文件，`git diff --check` 通过，Git 提示 WorkspaceScenes.tsx 的 LF/CRLF 转换 | 无 Rust、Tauri 配置或依赖变更，未运行 Cargo。未构建、截图或运行测试代码 |

**G3 通过，交付 [B3 人工验收](./ACCEPTANCE.md#b3-d1)。** 仅代表上述源码审查和编译检查完成，2026-12-31 用户已确认 B3 d1 整批通过，见 [G4 记录](./ACCEPTANCE.md#b3-用户结果与复验)。

## B2 d1

以 main @ 90cbe603、r3 G1 和 2026-12-29 用户确认的 [B2 p1](./PROTOTYPE.md#b2-体验路径) 为依据。交付范围是桌面 Prototype 内的产品演示。按 FR-06 直接接入已确认场景，清空候选登记，保留后续批次的本地清单和工作区重载机制。无存储迁移、Rust、权限或发布流程变更。

| 需求与条款 | 入口与状态归属 | 失败、隔离与清理 |
| --- | --- | --- |
| FR-02/04/06/08 · PROTO-02 至 04 · UI-05/06/09/10 · LINK-10/12/13 · AC-10/12 | [ReviewBar](../../../src/prototype/review/ReviewBar.tsx) 直接提供工作区与设置、SSH 与 SFTP 两组。控制台关闭后再触发共享弹窗，终端按目标 ID 恢复焦点 | 只浏览无副作用，× 保留用户操作。切换环境或重置以文档重载销毁全部内存和定时器。普通刷新回到 ENV-02 |
| FR-04/08 · WORK-01 至 05 · LINK-02/07/09 · AC-13 | [场景操作](../../../src/prototype/review/workspace-actions.ts) 按当前侧栏设置展开会话树，通过共享模板启动器生成独立三面板标签。按标签 ID 复用，模板副本与示例分离 | 侧栏缺失提供布局入口。切换同侧模块不取消传输。创建失败沿用模板回滚。固定、模板和树只用原型内存 |
| BR-01/05 · CONN-01 至 04 · UI-07 · LINK-01/03/04/12 · AC-14 | 场景调用普通新建、快连事件，编辑走树节点。新建、快连、独立串口编辑共用原型设备列表。当时的启动入口（`38f678b:src/prototype/session-launch.ts`）先判断协议，再使用原有启动器 | 未支持的四类仅保存、编辑和校验，不进入替换或建标签逻辑。连接器仍拒绝不支持的类型。SSH 拒绝和断线沿用 B1，退出本地进程由共享监督器处理 |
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
