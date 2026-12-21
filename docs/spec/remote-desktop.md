# 远程桌面与图形质量

> **简体中文** | [English](../en/spec/remote-desktop.md) · [SPEC 总览](../../SPEC.md) · [连接](./connections.md) · [工作区](./workspace.md) · [图形联动](./change-impact.md#link-06)

[后端与显示](#desk-01) · [剪贴板与认证](#desk-02) · [质量预算](#desk-03)

## DESK-01

**后端与就绪。** RDP 默认使用 FreeRDP，Windows 可选 MsTscAx，非 Windows 桌面始终解析为 FreeRDP。VNC 使用 LibVNCClient。三条路径都服从 CONN-02 和 CONN-03。会话标识、监听、后端资源、远端建立和首帧是不同的就绪条件。重连期间允许保留最后一帧，不得据此判定连接可用。

| 路径 | 画面与操作 |
| --- | --- |
| FreeRDP | 二进制区域帧在 Canvas 合成。支持键鼠、组合键、远端光标、文本剪贴板和分屏 |
| MsTscAx | Windows sidecar 托管原生子窗口。同步位置、DPI、焦点、可见性和弹窗遮罩，切走标签或最小化时隐藏，恢复时重算 |
| VNC | Canvas 区域更新，支持远端光标、键鼠、文本、组合键、剪贴板及刷新。远端改尺寸取决于服务端能力 |

**适应窗口。** 在已连接的 RDP 标签触发时按目标会话请求匹配窗口的分辨率。远端尺寸未变时可在本地缩放，输入仍映射到实际远端坐标。

## DESK-02

**剪贴板与认证。** FreeRDP 仅在面板可见、窗口和桌面获得输入焦点时允许远端文本写入本机剪贴板。粘贴先传文本，远端确认格式后再发送粘贴键，拒绝或超时提示失败。VNC 远端剪贴板回调只写入当前焦点会话的文本。

MsTscAx 禁用本地原生凭据弹窗，Windows 控件仍处理证书确认。识别出的登录拒绝不自动重试。用户选择修改凭据并重试时，仅对仍匹配的连接更新本次会话并解除共享引用，不改会话树或原共享凭据。固定标签的快照规则仍适用。

## DESK-03

**资源预算。** 调度器按下表从上到下选择首个符合条件的策略。目标帧率和 JPEG 质量上限是给支持该能力的连接器的预算，实际效果取决于后端。

| 条件 | 模式 | 目标 FPS | JPEG 上限 | 暂停画面 |
| --- | --- | ---: | ---: | --- |
| 应用文档隐藏 | `suspended` | 1 | 25 | 是 |
| 面板不可见 | `background` | 5 | 45 | 否 |
| 可见且聚焦 | `interactive` | 60 | 85 | 否 |
| 可见未聚焦 | `balanced` | 30 | 72 | 否 |

**验收示例**　并排显示两个图形面板，切换焦点时交换交互与均衡预算。切到其他标签后原生窗口不遮挡新标签。返回时仍是原会话。

**实现入口**　[`rdp-backend.ts`](../../src/lib/rdp-backend.ts) · [`RemoteDesktopViewClass.tsx`](../../src/components/terminal/RemoteDesktopViewClass.tsx) · [`NativeRdpHostView.tsx`](../../src/components/terminal/NativeRdpHostView.tsx) · [`VncViewClass.tsx`](../../src/components/terminal/VncViewClass.tsx) · [`ConnectionReadinessBarrier.ts`](../../src/services/connection/ConnectionReadinessBarrier.ts) · [`ConnectionQualityScheduler.ts`](../../src/services/connection/ConnectionQualityScheduler.ts) · [`native_rdp.rs`](../../src-tauri/src/protocol/native_rdp.rs)
