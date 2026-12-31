# 全局联动修改清单

> **简体中文** | [English](../en/spec/change-impact.md) · [SPEC 总览](../../SPEC.md) · [CORE-06](../../SPEC.md#core-06)

**先查变更对象，再用表格查漏。** 每次根据当前代码确定范围。示例文件可帮助定位，但不能限定检查范围。新增表单、迁移和独立实现自动纳入对应规则。每个相关入口都要核对，只有受影响的实现才需要修改。

| 涉及的能力 | 交叉核对 |
| --- | --- |
| [连接表单](#link-01) · [会话树与工作区](#link-02) · [协议与连接状态](#link-03) | [凭据、SSH 与 tmux](#link-04) · [配置与迁移](#link-09) |
| [终端与命令](#link-05) · [远程桌面](#link-06) · [SFTP](#link-07) · [AI](#link-08) | 输入目标、连接替换、面板切换和关闭时，回查 [工作区](#link-02) 和 [连接状态](#link-03) |
| 所有涉及设置、界面、平台、原生能力或交付的改动 | [设置与界面](#link-10) · [移动端](#link-11) · [IPC、原生依赖与 Prototype](#link-12) · [更新、发布与文档](#link-13) |

**使用方法。** 命中多行时合并检查。沿一个字段、动作或事件，从所有入口追到读取、执行、写入和再次打开，再从消费者反查生产者。删除或更名时同时查旧名称、存储键、事件名、兼容分支和文案。例外需要业务条款、平台限制或明确需求作为依据。

## LINK-01

**新建连接、快速连接与编辑连接**　[WORK-01](./workspace.md#work-01) · [UI-07](./frontend-design.md#ui-07) · [CONN-01](./connections.md#conn-01) · [VAULT-02](./data.md#vault-02)

| 入口 | 必须一起核对 | 保留的区别 |
| --- | --- | --- |
| [新建连接](../../src/components/dialogs/NewConnectionDialog.tsx) | 欢迎页事件经 [SessionEntryDialogs](../../src/components/layout/SessionEntryDialogs.tsx) 打开，会话树经 [SessionModule](../../src/components/modules/SessionModule.tsx) 打开。两处检查类型、默认值、凭据处理、提交和失败 | 全局入口保存到根目录，会话树按目标文件夹保存。创建配置不直接启动 |
| [快速连接](../../src/components/dialogs/QuickConnectDialog.tsx) | 同时查全局事件、会话树、移动标签栏的 SSH 入口，以及 `onConnect` 组装的标题、目标与协议配置 | 直接启动，遵循工作区复用规则，不自动创建树节点。本地有 Shell 列表和自定义两条路径 |
| 编辑连接 | 从树节点的类型和 `initialConfig` 追到各编辑表单、保存回调、节点名称及凭据引用。覆盖未改直接保存、修改、显式清空、取消、重新打开 | 不重选协议。保留节点身份、未改字段和其他引用者。编辑保存不替换运行中的连接 |

新建与快速连接共用[类型选项](../../src/components/dialogs/connection-type-options.tsx)、[排序存储](../../src/store/connection-type-order.ts)、[表单](../../src/components/dialogs/connection-forms.tsx)和[布局](../../src/components/dialogs/connection-dialog-layout.tsx)。修改任一入口时，按同一协议横向比较。

调整[连接类型列表](../../src/components/dialogs/ConnectionTypeList.tsx)时，按 [UI-09](./frontend-design.md#ui-09) 和 [LINK-10](#link-10) 核对两处的单列与网格、普通点击与实际拖动、浮动预览及取消后的光标和把手。编辑入口没有类型栏。

| 改动 | 新建连接 | 快速连接 | 编辑连接 |
| --- | --- | --- | --- |
| 增删或调整共有字段 | 字段、顺序、显隐 | 核对相同字段和适用的快捷路径 | 核对相对顺序、回填、隐藏值的保留或清除 |
| 默认值或类型变化 | 新配置初值 | 临时配置初值 | 已有值优先，单独处理旧数据缺字段、空值和用户清空 |
| 校验与提示 | 必填、错误、禁用、提交拦截 | 同步校验，失败不启动 | 检查独立保存条件，失败不覆盖旧值 |
| 保存与凭据 | 目标文件夹、创建、凭据引用 | 仅检查本次建连所需数据，不新增保存节点 | 更新原节点，区分沿用、改用、替换和解除引用 |
| 运行时映射 | 保存后从树启动 | 直接启动 | 修改后重新打开，再从树启动 |

| 协议 | 除共享表单外还要查 | 容易遗漏的边界 |
| --- | --- | --- |
| 本地 | `LocalForm`、`ShellPicker`、`LocalAdminOption`、默认 Shell、标签栏新建、`LocalConnector` | 列表直连与自定义启动的工作目录、管理员、启动命令和交互式选项各有适用范围 |
| SSH | `SshForm`、`useSshAuthentication`、登录补录、`sshLogin.ts`、`SshConnector` | 临时登录选择与保存配置分开。检查私钥来源、启动命令、后台与 tmux |
| RDP | `RdpForm` / `RdpFields`、[RdpConnectDialog](../../src/components/dialogs/RdpConnectDialog.tsx)、`RdpCredentialsDialog`、双后端 | 编辑单独回填，校验与新建、快速连接一致。运行时改凭据重试与编辑保存作用域不同 |
| VNC | `VncForm` / `VncFields`、[VncConnectDialog](../../src/components/dialogs/VncConnectDialog.tsx)、`VncConnector` | 密码保留、清空、替换和选择凭据。沿用 VNC 自己的认证条件 |
| Telnet | `TelnetForm`、`NetworkAddressFields`、[TelnetConnectDialog](../../src/components/dialogs/TelnetConnectDialog.tsx)、`StreamConnector` | 编辑保留原配置中的其他字段。核对主机、昵称、端口转换和提交条件 |
| 串口 | `SerialForm` / `SerialFields`、[SerialConnectDialog](../../src/components/dialogs/SerialConnectDialog.tsx)、设备枚举、`StreamConnector` | 按 [WORK-01](./workspace.md#work-01) 核对首次加载和刷新。若列表首项是 `COM1`，编辑回填的 `COM3` 或等待期间输入的 `COM5` 都应保留，只有空设备名才填入 `COM1` |

**提交联动。** RDP、VNC、Telnet 和串口的三个入口用 [canSubmitConnectionForm](../../src/components/dialogs/connection-form-validation.ts) 同时控制主按钮和提交回调。按 [UI-07](./frontend-design.md#ui-07) 核对以下场景。

- 保持端口有效，清空 RDP 主机或用户名、VNC 主机，确认按钮禁用。补全后按钮恢复可用。
- 分别核对 Telnet 和串口在名称框按 Enter、点击主按钮、取消的结果。刷新串口列表不得保存。快速连接的本地 Shell 列表保留独立的 `onAction`。

**追到实际使用。** 对照快速连接的配置构造与 `SessionModule` 中 `getSessionDataForNode` 从已存节点启动的映射，再查复制会话、固定、模板、恢复、重连及 Connector 参数。网络端口还要查 [network-port.ts](../../src/lib/network-port.ts) 和 [configImport.ts](../../src/services/configImport.ts) 中的配置与模板校验。移动端只核对可用的 SSH 路径。

## LINK-02

**会话树、标签与工作区**　[WORK-01 至 WORK-05](./workspace.md) · [UI-06](./frontend-design.md#ui-06)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 节点结构、名称和操作 | `SessionTreeRow`、`SessionModule`、[ssh-profiles.ts](../../src/store/ssh-profiles.ts)、搜索、右键、多选、拖放、复制和导入 | 核对根节点、父子关系、排序、重命名与凭据引用。删除树节点和关闭会话分别处理 |
| 会话树选择 | 从选中目标反查行组件、菜单、批量操作、空白清除、凭据解析与 [tmux 缓存](../../src/store/ssh-tmux-sessions.ts)，联查 [LINK-04](#link-04) 和 [LINK-10](#link-10) | 核对普通多选与后台会话单选互切、不同父配置下的同名项、右键、排序、刷新和删除。选中不等于连接，子项不能成为父配置批量操作的目标 |
| 启动、复用、复制 | 欢迎页、树单选和批量、快速连接、`TabBar` 新建与复制、[session-launch.ts](../../src/lib/session-launch.ts)、`tabs.ts` 和 `panes.ts` | 核对首个可复用目标、固定和交互式本地例外。复制配置后新会话独立，桌面加号与移动加号目的不同 |
| 分屏、焦点、拖动、关闭 | `TabBar`、`SortableTab`、`PaneContainer`、`PaneView`、[panes.ts](../../src/store/panes.ts)、标签拖放状态和窗口尺寸协调 | 核对整树移动、面板比例、最大化、重命名、单个及批量关闭与取消。焦点影响输入和画质，布局调整保留连接 |
| 固定和模板 | `WorkspaceTemplateDialog`、[workspace-template.ts](../../src/lib/workspace-template.ts)、[pinned-tabs.ts](../../src/lib/pinned-tabs.ts)、解锁后恢复和旧数据 | 核对面板树、字号覆盖、焦点、启动命令选项、SSH 附着信息与凭据引用。普通标签、自动恢复快照、手动打开模板的生命周期和同步范围不同 |
| 插槽、侧栏、视图模式 | `default-slot-config.ts`、`slot-config.ts`、`activity-registry.tsx`、`LayoutSettings`、`SlotManager`、标题栏、顶部/底部、悬浮栏和 `useViewMode` | 核对普通、专注、沉浸与区域让位。按 [UI-10](./frontend-design.md#ui-10) 检查多实例焦点切换、按键归属与监听清理。SFTP 的动态目标与持久化侧边分开，收起面板保留任务 |

## LINK-03

**协议与连接生命周期**　[CONN-01 至 CONN-04](./connections.md) · [CORE-02、CORE-03](../../SPEC.md#全局约束)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 新增、调整或移除协议 | [terminal.ts](../../src/types/terminal.ts)、[LINK-01](#link-01)、树与标签图标、平台过滤、[ConnectorFactory](../../src/connectors/ConnectorFactory.ts)、`PaneView`、[LINK-09](#link-09)、[LINK-12](#link-12) | 对照已存配置、临时会话与后端能力。停用入口时明确旧节点、模板、快照和导入处理 |
| 状态、就绪与错误 | Connector 事件、`ConnectionStateEmitter`、`ConnectionReadinessBarrier`、[ConnectionSupervisor](../../src/services/connection/ConnectionSupervisor.ts)、[tabs.ts](../../src/store/tabs.ts)、`connectionErrors.ts` 与提示层 | 核对先监听后启动、阶段与健康、错误分类、标签汇总、桌面遮罩和移动状态。旧代次事件不能覆盖新连接，首帧与连通分别判断 |
| 失败和恢复 | 首次、已连接后掉线、自动与手动重连、认证等待、离线队列、网络恢复、取消与关闭 | 区分等待和消耗次数、稳定后重置、串口设备与网络故障、本地进程退出。终止后无排队重启 |
| 更换连接或销毁 | `tabs.ts`、`ConnectionQualityScheduler`、监听与计时器、IPC 通道、Rust 资源、待处理弹窗、AI 绑定、SFTP、tmux 与后台计数 | 分别检查重连、移除面板、关闭标签和退出。逻辑会话可沿用，旧回调、任务授权和原生句柄不得转移到新连接 |

## LINK-04

[SSH 代理](./connections.md#ssh-04)联查设置、三种表单、凭据与跳板节点、重连、tmux 复用和独立管理、SFTP 复用失败后的独立建连、移动端、模板和备份。对照实际路径和最新配置，检查同 ID 换地址、跳板节点变更、凭据长度、断线与超时分类，以及 SFTP 恢复后的传输条件。

**保险库、认证、主机信任与 tmux**　[VAULT-01、VAULT-02](./data.md) · [SSH-01 至 SSH-04](./connections.md#ssh-01) · [DESK-02](./remote-desktop.md#desk-02)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 保险库或秘密类型 | `CredentialSettings`、解锁弹窗、[credentials.ts](../../src/store/credentials.ts)、`credential-vault.ts`、`credentialProfileMigration.ts`、启动、备份与 Git | 分清共享凭据、连接专用凭据和 AI 密钥。锁定、取消、迁移失败、写入失败和显式清空分别处理。检查日志、提示与导出不泄露明文 |
| 保存、替换、删除、显示密码 | SSH / RDP / VNC 三类入口、手动输入与共享选择、`secureConnectionConfig`、模板、固定标签、活动引用和设置迁移 | 检查引用共享时另存、清空后不回填、解除引用、显示开关与解锁条件。临时登录和原生 RDP 重试不改共享凭据 |
| SSH 登录或信任 | 表单、`SshPasswordPromptDialog`、私钥文件、[sshLogin.ts](../../src/services/connection/sshLogin.ts)、`SshConnector`、`ssh.rs`、`ssh_auth.rs`、SFTP 与 tmux 的独立或复用路径 | 核对超时起算、空密码与取消、自动与手动重试的选择复用、首次与变更密钥、移动端存储位置。已认证连接复用与重新认证分别判断 |
| 后台会话 | 会话树统一列表、树中新建与标签后台模式的方式选择及检测状态（UI-07）、标签内共用的新建行与恢复列表、按实现恢复、远端重命名与名称引用迁移、Agent 管理通道和旧宿主失败诊断、后台创建、活动信息、附着与接管、结束确认、列表缓存与本机标签、普通与沉浸标签提示、设置、会话树管理、标签控件、`ssh-tmux.ts`、[sshTmuxSessions.ts](../../src/services/connection/sshTmuxSessions.ts)、会话缓存与标签、`ssh/tmux.rs`、固定恢复、通知和 AI | 区分请求开启、实际附着、断开与明确结束。核对无托管目标时禁止单独开启后台模式、旧快照回到普通 SSH、同名目标、抢占、恢复启动命令、结束后重连。Android 前台服务独立，见 [LINK-11](#link-11) |

## LINK-05

**字符终端、命令与通知**　[TERM-01 至 TERM-03](./terminal.md) · [WORK-03](./workspace.md#work-03) · [AI-02](./ai.md#ai-02)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 显示或数据流 | `TerminalSettings`、`TerminalDisplaySettings`、[TerminalViewClass](../../src/components/terminal/TerminalViewClass.tsx)、`terminal-runtime.ts`、面板缩放、Connector、Rust 输出解码 | 本地、SSH、Telnet、串口分别核对输出、尺寸与清理。字号区分全局、面板覆盖和快照。配色、背景和渲染方式见 [LINK-10](#link-10) |
| 输入、选区、剪贴板、链接、搜索 | 键盘、右键及快捷复制粘贴、触屏与输入法、`terminal-paste.ts`、`wrapped-terminal-links.ts`、`TerminalSearchBar` | 核对焦点、无选区快捷键、换行、跨行链接和搜索范围。SSH 粘贴换行规则不外推到其他协议，图形输入见 [LINK-06](#link-06) |
| 历史与快捷命令 | `HistoryModule`、`MobileHistoryRow`、`QuickCmdBar` 条形与面板模式、`QuickCommandManagerDialog`、`history.ts`、`quick-commands.ts`、移动入口、补全源、导入导出 | 覆盖新增、从历史转存、编辑、删除、排序和单发/群发。历史与快捷命令的回车、确认、去重和同步范围不同。跳过不可用及图形目标 |
| 补全与时间线 | `AutocompleteTerminalAddon`、`TerminalAutocompleteUI`、`completion-insertion.ts`、命令行解析与提交事件、`CommandTimelineController`、`TerminalTimeline` | 检查来源开关、光标处替换、确认/取消、命令边界与滚屏定位。区分插入文本与执行命令 |
| 通知 | OSC 9、OSC 633、`LongCommandTracker`、`terminalNotificationService.ts`、通知 Store、`NotificationCenter`、系统权限与点击目标 | 核对重复抑制、tmux 排除、已读和清空。终端通知定位会话，更新通知定位设置，SFTP 进度和 Android 后台提醒保留各自触发条件 |

## LINK-06

**远程桌面**　[DESK-01 至 DESK-03](./remote-desktop.md) · [LINK-03](#link-03)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 后端、认证和连接 | `ConnectionSettings`、`rdp-backend.ts`、工厂、`RdpConnector`、`NativeRdpConnector`、`VncConnector`、Rust 协议及 [msrdpax-host](../../src-tauri/native/msrdpax-host/) | 对照 FreeRDP、Windows MsTscAx 和 VNC 的能力、证书处理、登录拒绝和重试。区分用户偏好与平台实际可用后端 |
| 画面、焦点和资源 | `BaseGraphicalConnector`、`BaseGraphicSessionView`、RDP/VNC 视图、`NativeRdpHostView`、窗口协调、质量调度、帧回调和 FFI | 核对首帧、增量与完整刷新、分屏、遮罩、DPI、隐藏、最小化、恢复与销毁。Canvas 和原生子窗口分别处理，预算受后端能力限制 |
| 尺寸和输入 | `rdp-resolution.ts`、适应窗口入口、实际远端尺寸、指针映射、键鼠组合、光标和剪贴板通道 | 区分本地缩放与远端改分辨率。只有正确的焦点会话才能处理相应输入和剪贴板，保留各协议的确认、超时和失败处理 |

## LINK-07

**SFTP 浏览与传输**　[SFTP-01 至 SFTP-03](./sftp.md) · [CORE-05](../../SPEC.md#全局约束)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 打开、切换与定位 | 会话树、活动 SSH 标签、`sftp-panel.ts`、侧栏布局、[SftpSidebar](../../src/components/layout/SftpSidebar.tsx)、`sftp.rs` | 区分独立建连和复用。核对主目录、路径栏、刷新、迟到结果及目标切换。收起、切换目标、关闭浏览会话和取消任务分别处理 |
| 传输、进度和中断 | 文件/目录选择、拖放、上传与下载选择、`useSftpTransfer`、`sftp-transfer.ts`、通知、`SftpConflictDialog`、[传输后端](../../src-tauri/src/protocol/sftp/) | 进度、冲突响应、等待超时和取消都匹配同一传输。核对并发入口、当前文件、总进度、结束和清理 |
| 覆盖和文件落盘 | `upload.rs`、`download.rs`、`transfer.rs`、路径工具及冲突文案 | 分别检查跳过、覆盖、终止、递归目录、链接、权限和同名目标变化。保留上传可部分写入与下载临时文件复核替换的区别 |

## LINK-08

**AI 配置、对话与接管**　[AI-01 至 AI-04](./ai.md) · [LINK-04](#link-04) · [LINK-05](#link-05)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 服务与密钥 | `AiSettings`、`AiProfileSelect`、[ai.ts](../../src/store/ai.ts)、保险库、侧栏注册与布局、`aiService.ts` | 核对首个、切换、编辑留空、删除活动/最后配置、密钥引用和不可用服务。配置、密钥与会话历史分别管理 |
| 话题与流式消息 | `AiModule`、上下文选项、消息记录、请求与渲染、停止、重试、重新生成、收起和重启恢复 | 区分当前话题历史与终端内容。收起保留任务，重启处理未完成消息。检查旧响应不会串到其他话题 |
| 代码插入 | Markdown 选区/整块、`terminal-text-insertion.ts`、多行确认、原目标焦点与粘贴路径 | 切换焦点、目标失效或取消时不误发，保持尾部换行处理和不自动执行的语义 |
| 接管与授权 | `AiTakeoverPanel`、[aiTakeoverService.ts](../../src/services/aiTakeoverService.ts)、`aiTerminalBridge.ts`、终端手动输入、SSH/tmux 和会话生命周期 | 核对 Shell、授权模式、命令批准、停止条件、原连接与窗格绑定。换焦点不转移授权，换连接、拒绝或停止后不继续发命令 |

## LINK-09

**配置、迁移、备份与同步**　[DATA-01 至 DATA-03](./data.md#data-01) · [WORK-04](./workspace.md#work-04)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 增删字段、改名或改默认值 | 类型、Store 初值、设置范围与归一化、版本与迁移、持久化筛选、`appStorage.ts`、读取方、重启和重置 | 先按 DATA-01 判定运行时、本机、JSON、Git 归属。区分缺失、空值、`false`、零、显式清空与非法数据，保留旧版本用户选择 |
| 节点、会话或模板格式 | `ssh-profiles.ts`、`local-terminal-migration.ts`、凭据迁移、固定和模板转换、[configImport.ts](../../src/services/configImport.ts) | 检查旧协议、ID、父子关系、面板比例、端口、秘密引用与缺失凭据。直接读取、旧数据迁移和外部导入都要核对 |
| JSON 备份、恢复或清空 | `DataSettings`、导出与解析、解锁、确认、批量写入、回滚、恢复后写同步文件 | 核对缺类别、空列表、损坏和写入失败。区分空连接与空命令、清空凭据与清空数据、恢复成功与后续同步失败 |
| Git 同步 | `git-sync.ts`、[gitConfig.ts](../../src/services/gitConfig.ts)、`gitService.ts`、`git_sync.rs`、导入校验和刷新 | 选目录、写文件、推送、拉取导入分别核对。白名单与 JSON 范围独立。区分仓库已变、本地写入失败和成功刷新断开连接 |

## LINK-10

**从源状态核对到最终显示。** 同一状态只定义一份展示映射。按 [UI-09](./frontend-design.md#ui-09) 检查公共组件默认反馈、原生和第三方控件实际输出的属性、父子样式叠加和跨入口差异。逐项核对组合状态进入、退出和取消后的反馈。样式修改只呈现已有事实，缺少业务信息、需要改变事件处理或操作条件的部分另列。

**设置、公共界面与国际化**　[UI-01 至 UI-10](./frontend-design.md) · [CORE-04、CORE-05](../../SPEC.md#全局约束)

**从基础操作反查所有反馈。** 新增操作、组件或入口时，从动作推导适用状态。修改任一状态或样式时，反向找出使用它的所有操作。按 [UI-09](./frontend-design.md#ui-09) 确定反馈和组合状态，无需先登记页面。

1. **界定操作。** 明确谁对什么目标做什么、状态何时出现和退出。覆盖同一动作的鼠标、键盘和触控路径，以及取消、中断和恢复。
2. **双向查找。** 从样式端沿主题变量、公共类、组件变体和封装查到调用者及局部覆盖。从行为端独立追踪原生控件、事件处理、业务状态和渲染条件，找到未复用公共组件的实现。继续追查 `aria-*`、`data-*`、伪类、父子联动、条件类名、内联样式、伪元素和动画。搜索词随实际命名扩展。
3. **按用途归类。** 按 [UI-09](./frontend-design.md#ui-09) 分别核对完整视觉反馈与布局。逐项比较同类操作的触发、反馈和退出条件，尤其检查额外的伪元素、标记、描边和阴影。布局差异不能推导出状态样式例外。保留视觉差异需引用主责条款和具体依据。
4. **在共用处修改。** 核对主题、平台、浮层和组合状态，检查共用变量的其他用途。交付时说明复用范围、独立覆盖、保留差异、布局是否变化及未验证项。

对每种基础交互，从状态来源逐一追到所有展示入口，包括同一状态派生出的值、不同平台、显示模式、溢出菜单和 Prototype。核对进入、切换、取消、刷新、删除和重新打开时的反馈。即使某入口没有任何状态样式，也要检查。行为差异单列，样式调整不改变行为。

- 调整输入焦点时，从“正在编辑哪个字段”出发，同时查 `:focus`、`:focus-visible`、`:focus-within`、`ring`、`outline` 和本地焦点状态。核对单个输入框与组合输入框的外层边界、内部按钮及错误提示，避免出现双重轮廓或焦点消失。
- 调整选中态时，从“当前选了哪个对象、视图、模式或取值”出发，追踪 `selected`、`active`、`current`、`checked`、`mode`、`value` 等实际状态及其消费者。例如沿 `activeTabId` 核对所有标签展示和切换菜单，区分当前选择与拖动、按下或临时高亮。
- 调整鼠标拖动光标时，按 [UI-09](./frontend-design.md#ui-09) 联查 [LINK-01](#link-01) 的连接类型、[LINK-02](#link-02) 的会话树及标签和 [LINK-05](#link-05) 的底部快捷命令栏和管理弹窗。核对鼠标与其他输入的区分、跨区域移动和异常退出时的恢复。
- 连接类型、快捷命令管理、底部快捷命令栏、会话树和标签共用拖动反馈，联查手柄、预览、占位、落点和减少动态效果。管理弹窗核对行内按钮、键盘排序、触屏滚动、筛选和草稿。底栏核对条形、面板和点击发送。树中区分前后、移入文件夹和同一目标同一实现的后台会话子项排序。标签核对分组、拖出分屏、取消及移动端限制。
- 键盘排序联查预览移动、让位、落位和减少动态效果。[LINK-11](#link-11) 的移动按键编辑器沿用网格预览，保留手柄触控和移除操作。[LINK-02](#link-02) 分屏和 [LINK-07](#link-07) SFTP 共用区域提示，分别核对方向、窄面板、原生窗口遮挡与文件拖放命中、离开、上传列表。

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 设置页或开关 | `SettingsDialog`、`settings-dialog.ts`、各设置页、[settings.ts](../../src/store/settings.ts)、`settings-values.ts`、实际消费方和 [LINK-09](#link-09) | 核对桌面导航、移动目录、通知跳转、默认值和重新打开。明确影响当前会话、下次启动或仅某面板 |
| 主题、字体、图标、背景 | `App.tsx`、`index.css`、`tokens.css`、公共组件、各壳层、Portal、`themes.ts`、`MoodButton` 和终端渲染 | 对照浅色、桌面/移动深色、自定义和系统切换。核对背景图、透明度、焦点和减少动态效果。界面、终端、远端画面分开 |
| 弹窗、菜单、快捷键和反馈 | [ui](../../src/components/ui/)、`PendingDialogs`、`useDialogState`、队列与调用方、键盘、Android 返回、原生遮罩、Toast 与通知中心 | 不同入口核对打开、排队、外部点击、取消、焦点归还和过期请求。确认步骤与错误恢复遵循主责条款 |
| 文案、语言和错误 | [i18n](../../src/i18n/)、全部调用点、插值、可访问名称、工具提示、错误映射、内置根名称、原生资源、用户指南与快捷键 | 更名或语义变化同步键和各语言值并清理旧键。检查长文本、系统语言切换和自定义名称。保留机器可读错误码与用户数据 |

**行为联动验收。** 按交互追踪开始、更新、结束与中断，覆盖悬停和焦点交叠、拖动取消和捕获丢失、触控菜单与点击互斥。共用布局时逐平台核对实际命令与权限，分别验证排序和跨区域放置，避免复用组件时开放额外操作。

## LINK-11

**移动端与平台差异**　[PLAT-01、PLAT-02](./platform.md) · [UI-08](./frontend-design.md#ui-08)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 平台可用性与导航 | `platform.ts`、`App.tsx`、[MobileAppShell](../../src/components/layout/MobileAppShell.tsx)、连接类型、会话菜单、设置目录、底栏和 [LINK-12](#link-12) | 桌面、Android、iOS 分开核对可见入口与实际后端。隐藏的入口也要检查快捷键、已存配置及事件触发。窄桌面仍属桌面 |
| 按键、触控与软键盘 | `mobile-terminal-keys.ts`、按键栏与编辑器、设置归一化、`AndroidTerminalControls`、选区、滚动、`mobile-shell.css` 和原生窗口 | 组合键定义、排序、保存、长按、连发和滑出命中一致。分别核对安卓横屏、IME、iOS 可见视口、安全区与焦点 |
| 文件选择与私钥 | `CredentialSettings`、SSH 表单和登录补录、[privateKeyFile.ts](../../src/services/connection/privateKeyFile.ts)、`sshLogin.ts`、平台文件权限 | 区分桌面文件路径、移动端读取的正文、Android `content://` 和 iOS 授权范围。核对取消选择、读取失败、重新打开和加密保存 |
| 返回、前后台与通知 | `android-back.ts`、`useAndroidBackHandler`、`useAndroidSshBackground`、`android_ssh_background.rs`、[Android 插件和前台服务](../../src-tauri/gen/android/app/src/main/java/com/lazyterm/)、Manifest 与权限 | 检查返回优先级、后台服务计数、关闭开关、断线与恢复提醒、回到首页。服务、连接重试和远端 tmux 分别处理 |

## LINK-12

按 [CORE-07](../../SPEC.md#core-07)、[原型管理](../process/prototype.md)和 [PROTO-01 至 07](./prototype.md) 核对同一 Prototype 中的产品演示与候选交互。记录可演示范围、隔离方式、正式版保持不变的入口和须真实环境验收的差异。交付时复核共享界面和独立实现。

**IPC、原生依赖与 Prototype**　[CORE-02、CORE-03](../../SPEC.md#全局约束) · [PLAT-01](./platform.md#plat-01) · [开发工作流](../developer/development-workflow.md)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 应用标识或数据目录 | Tauri 配置、[启动入口](../../src-tauri/src/lib.rs)、WebView 用户数据、[本地配置](./data.md#data-01)和更新缓存 | 按 PLAT-01 核对桌面 Dev 与安装版的目录隔离，分别检查 Prototype、移动端和发布包标识 |
| Tauri 命令、事件、通道或错误 | TS 类型、Connector/Service、[tauri.ts](../../src/services/tauri.ts)、Rust 参数、`types.rs`、`protocol/mod.rs`、[lib.rs](../../src-tauri/src/lib.rs)、[capabilities](../../src-tauri/capabilities/)、前后端日志与错误映射 | 检查字段命名、可选值、二进制格式、调用顺序、监听注册/解除、会话隔离、取消和资源释放。逐平台核对注册和权限，不为未使用的平台扩大权限 |
| 错误码和诊断 | Rust `error.rs`、`logging.rs`、前端 `logger.ts`、`errorUtils.ts`、`connectionErrors.ts`、[connectionErrorService.ts](../../src/services/connectionErrorService.ts)、状态提示与排障文档 | 追踪错误分类到重试决策、用户提示与技术详情。翻译不改变分类，敏感数据不进入日志或错误详情 |
| 依赖、原生库、FFI 与 sidecar | `package.json`、`Cargo.toml`、对应锁文件、`build.rs`、包装层、原生进程协议、各平台 Tauri 配置、[准备和打包脚本](../../scripts/)、CI、[第三方声明](../../THIRD_PARTY_NOTICES.md) | 区分 Windows 运行库和 sidecar、macOS 动态库、Linux 源码依赖和移动条件编译。检查架构、随包文件、运行时查找、退出与许可 |
| 共用 UI 或服务接口 | [vite.config.ts](../../vite.config.ts) 的 Prototype 入口和别名、[src/prototype](../../src/prototype/)、`tauri.prototype.conf.json`、Rust `prototype` feature、[Prototype 说明](../prototype.md) | 核对连接器、SFTP、存储、Git、插件、通知和更新的替代路径。Prototype 保留独立数据与能力边界，不能因复用 UI 接通真实协议或外部服务 |
| 产品演示中的工作区与设置 | [PROTO-04](./prototype.md#proto-04)、[会话启动](../../src/lib/session-launch.ts)、[模拟终端](../../src/prototype/shell.ts)、[模拟更新](../../src/prototype/AboutSettings.tsx)、[场景](../../src/prototype/review/WorkspaceScenes.tsx) | 同查开发与分发别名。新建、快连、编辑与树启动保持各自结果，六类会话都通过原型连接器。核对独立串口编辑、OSC 通知、背景选择和关于页，不得调用真实设备、文件或更新 |
| 产品演示中的运维与数据 | [PROTO-03/05](./prototype.md#proto-05)、[环境](../../src/prototype/environment.ts)、[场景](../../src/prototype/review/operations/Operations.tsx)、[传输](../../src/prototype/transfers.ts) | 联查 LINK-03/04/07/09/10。核对登录取消、路径失效、分离与结束、并发冲突、清空和恢复。开发及分发均只用内存，重置丢弃旧任务，不能将虚拟 Git 或文件服务接到普通应用 |
| 产品演示中的远程与 AI | [PROTO-03/06](./prototype.md#proto-06)、[连接器](../../src/prototype/ConnectorFactory.ts)、[画布与设备](../../src/prototype/remote/)、[助手](../../src/prototype/assistant.ts)、[场景](../../src/prototype/review/remote/RemoteScenes.tsx) | 联查 LINK-01 至 03、05/06、08 至 10。核对首帧与重连、串口刷新与回填、群发目标、话题中止、插入确认和授权绑定。模拟入口不得调用原生协议、设备、外部模型或系统命令 |
| 移动与边界 | [PROTO-03/07](./prototype.md#proto-07)、[平台与环境](../../src/prototype/review/workspace.ts)、[移动视口与场景](../../src/prototype/review/edge/)、[平台适配](../../src/prototype/review/device-platform.ts) | 联查 LINK-01 至 05、07 至 11。核对本地与分发的七个桌面环境、移动平台筛选、尺寸切换保留草稿、确认清理、并发弹窗、重连与授权隔离、密集输出终止。普通应用不加载适配层，真机行为另验 |

## LINK-13

调整开发管理规则时联查 [CORE-07](../../SPEC.md#core-07)、[协作规则](../../AGENTS.md)、[阶段与模板](../process/README.md)、开发工作流、贡献指南、PR 模板和中英文索引。核对第一处修改、确认权限、裁剪条件、验收事实和跨会话恢复是否一致。

[应用代理](./platform.md#plat-03)联查代理管理、本机偏好、保险库、自动与手动检查、备用清单、原生下载和 AI 对话及接管。核对系统、直连、独立覆盖、偏好损坏、长凭据、IPv6、Android 系统选择、保险库解锁、代理失败分类、取消下载与超时清理，SSH 与 Git 分开处理。

按 [REL-01](./platform.md#rel-01) 联查分段响应、重开页面后的取消与安装、并行实例的文件隔离与过期清理、暂时不可读与损坏的不同恢复路径、DMG 校验与打开超时、APK 解析失败及授权期间新取得的校验值。按 [PLAT-03](./platform.md#plat-03) 和 [AI-01](./ai.md#ai-01) 核对 PAC 取消后的并发查询、超时与迟到回调、Cookie 后台保存、慢速消费、流结束、中止及各代理模式下页面刷新时的资源释放。

**更新、发布、品牌与文档**　[REL-01、REL-02](./platform.md#rel-01) · [发布流程](../developer/release-process.md)

| 触发点 | 联动检查 | 保留的差异与验收结果 |
| --- | --- | --- |
| 更新源、版本比较、下载和安装 | `update-config.ts`、`updateService.ts`、`useUpdateNotification`、`AboutSettings`、通知跳转、`updater.rs`、Android 安装插件 | 对照 GitHub API、备用校验清单和 Gitee 页面，区分发现新版、无法确认与下载失败。核对平台架构、资产命名、下载进度、校验值可用性和失败恢复。保留自动静默与手动提示差异 |
| 版本、产物或分发 | [update-version.js](../../scripts/update-version.js)、REL-02 的版本文件、Tag、[工作流](../../.github/workflows/)、安装包命名、签名、校验和、来源证明、发布说明与下载入口 | 核对产物名可被更新器识别。区分正式发布、iOS 调试产物、源码分发、Gitee 分支镜像和 Release 附件 |
| 图标、名称或品牌 | `AppLogo`、`ConnectionLogo`、`brand.css`、网页图标、[图标资源](../../src-tauri/icons/)、安装器与快捷方式、macOS 和 Android 启动图标、关于页及 README | 区分应用内标志与平台图标。展示名变更不自动改变包标识、存储空间、更新地址和签名身份 |
| 功能、入口或维护方式 | 中英文 SPEC、两个 README 与文档索引、用户指南、快捷键、故障排查、架构、开发和发布文档、贡献指南与 PR 模板 | 只同步受影响的说明。保留历史版本记录，链接到行为主责条款。新增独立入口时更新本清单及对应索引 |

[SSH-05 Agent](./connections.md#ssh-05) 按 LINK-02 至 LINK-05 核对后台模式菜单、会话 ID、用户与代理路径、重连、分离、退出、启动命令和终端重绘。按 LINK-09 至 LINK-13 核对快照隔离、桌面与 Android 入口、翻译、IPC、Agent 独立版本、V1 列表兼容、更新与降级提示、三种 Linux 内置产物与独立包、架构识别、安装确认与替换保护、[使用指南](../developer/linux-agent.md)、[协作设计](../developer/ssh-session-collaboration.md)、英文镜像和索引。组件同仓管理，未安装不影响普通 SSH 与 tmux，禁止静默部署。

## 交付示例

**假设调整网络端口校验。** 先改 [CONN-01](./connections.md#conn-01)，再依次核对 LINK-01 的新建、快速连接与编辑，LINK-02 的保存后启动和快照，LINK-03 的实际连接参数，LINK-09 的 JSON/Git 导入，LINK-10 的错误文案及 LINK-11 的移动 SSH。确认拒绝的值不能提交或导入，已有合法端口保存后不变。串口设备名和本地 Shell 不适用网络端口规则。

交付时可合并同一实现覆盖的入口，分别说明**已同步、保持不变或不适用及原因、已做检查与待人工确认项**。示例描述的是核对方法，不代表已修改端口规则或已做运行验证。
