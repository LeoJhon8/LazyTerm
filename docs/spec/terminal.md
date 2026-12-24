# 字符终端、命令与通知

> **简体中文** | [English](../en/spec/terminal.md) · [SPEC 总览](../../SPEC.md) · [工作区](./workspace.md) · [AI](./ai.md) · [平台](./platform.md) · [终端联动](./change-impact.md#link-05)

[终端输入](#term-01) · [命令与回车](#term-02) · [通知](#term-03)

## TERM-01

**输入和显示。** 本地、SSH、Telnet 和串口共用 xterm.js 视图。按会话分发输出，按连接顺序写入输入及尺寸变更。切换标签、视图或面板后，键盘输入跟随活动面板。终端粘贴路径将 SSH 文本中的 CRLF 和单独 CR 归一为 LF，其他协议保留传入文本。

- 默认字号 14，回滚 10000 行，光标为闪烁竖线。面板级缩放不改全局字号。透明或图片背景需要兼容的渲染路径。
- 默认不选中即复制，右键显示菜单，可改快速复制粘贴。搜索只针对当前终端缓冲区，支持区分大小写、整词与正则。命令时间线和自动补全默认关闭，补全源初始为空，可选历史和快捷命令。

**Agent 恢复。** 按 SSH-05 恢复有限屏幕与滚动历史，普通终端用现有回滚，交互全屏程序依靠重绘。重连不重复触发历史通知或执行历史输入。

## TERM-02

**命令目标和回车。** 只有已连接的字符终端可接收命令。焦点目标见 WORK-03。发送到全部时跳过图形和未连接的会话。

| 入口 | 行为 |
| --- | --- |
| 历史记录 | 忽略纯空白，完全相同的命令移到最前，默认最多 30 条。点击发送时追加回车，发送到全部前确认 |
| 快捷命令栏 | 条形和面板按用户排序显示，拖动反馈见 [UI-09](./frontend-design.md#ui-09)。有效换位同步管理弹窗，取消或原位松开保留顺序，拖动不发送命令。点击写到焦点终端，菜单可发往全部。将命令中的换行转为回车，不隐式补末尾回车 |
| 快捷命令管理 | 按 [UI-09](./frontend-design.md#ui-09) 拖动排序。搜索时按可见项定位，在完整顺序中移动对应命令。仅有效换位后写入并清除表头排序状态。取消、无目标或原位松开不写入。拖动不切换编辑对象、不丢弃草稿、不改变勾选、不发送命令 |
| AI 代码块 | 走终端粘贴路径，目标与多行确认见 AI-02 |

**验收示例**　焦点在 RDP 时点击历史命令，不应把命令发送到旁边的 SSH。焦点切到 SSH，点击没有结尾换行的单行快捷命令，文本进入终端但不额外提交。

## TERM-03

**SSH 通知。** 可靠通知默认开启，仅处理未激活 tmux 持久化的 SSH。

- OSC 9 通知去除控制字符影响、合并空白，忽略空消息，最长 240 个字符。已被终端程序通知覆盖的运行中命令不重复提示完成。
- 长命令依赖成对的 OSC 633 开始和结束事件，默认阈值 3 分钟，可设 1–120 分钟。无开始事件不能靠空闲时间推断完成。
- 通知中心按新到旧保留最近 80 条，支持已读和清空，终端通知关联来源会话。系统通知受平台和权限影响。Android 后台连接状态提醒见 PLAT-02。

**实现入口**　[`TerminalViewClass.tsx`](../../src/components/terminal/TerminalViewClass.tsx) · [`terminal-paste.ts`](../../src/lib/terminal-paste.ts) · [`history.ts`](../../src/store/history.ts) · [`HistoryModule.tsx`](../../src/components/modules/HistoryModule.tsx) · [`QuickCmdBar.tsx`](../../src/components/modules/QuickCmdBar.tsx) · [`LongCommandTracker.ts`](../../src/components/terminal/LongCommandTracker.ts) · [`terminalNotificationService.ts`](../../src/services/terminalNotificationService.ts) · [`notifications.ts`](../../src/store/notifications.ts)
