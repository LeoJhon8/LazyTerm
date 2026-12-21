# SFTP 文件传输

> **简体中文** | [English](../en/spec/sftp.md) · [SPEC 总览](../../SPEC.md) · [SSH](./connections.md) · [工作区](./workspace.md) · [传输联动](./change-impact.md#link-07)

[浏览会话](#sftp-01) · [传输与冲突](#sftp-02) · [下载提交](#sftp-03)

## SFTP-01

**入口与生命周期。** 桌面从活动 SSH 会话打开时复用已认证连接，从保存的 SSH 配置打开时独立建连。文件管理侧栏默认在右，可移到左侧。面板保留浏览会话。折叠或切换可见性不取消传输。切换目标或卸载时清理旧浏览会话，迟到的目录结果不得覆盖新目标。

打开[文件管理侧栏](../../src/store/sftp-panel.ts)时回到普通视图。传输期间从其他主机再次打开只展开现有侧栏，保留当前目标和方向。相对路径从远端主目录解析，路径栏显示服务器解析后的目录。传输以当前浏览目录为基准，单纯浏览不写远端。

## SFTP-02

**传输与冲突。** 展示整体和当前文件进度，按传输标识隔离进度、冲突和取消请求。同名文件逐项决定，跳过后继续其余项。等待决定超过 10 分钟停止该次传输。

| 方向 | 冲突选择 | 写入与中断结果 |
| --- | --- | --- |
| 上传 | 覆盖、跳过 | 需要时创建远端目录。取消后已写内容保留，当前文件可能不完整 |
| 下载 | 覆盖、跳过、停止下载 | 递归保留空目录。先写同目录临时文件，完成并复核后才替换。中断或失败保留当前原文件 |

## SFTP-03

**下载提交。** 若已确认的目标被修改、替换或删除，停止下载。原本不存在的路径不得覆盖传输期间新出现的文件。覆盖符号链接时替换链接本身，保留其指向的文件。Linux 和 macOS 覆盖普通文件时保留原读写执行权限。

**验收示例**　批量下载时跳过第一个同名文件。第二个确认覆盖后，本地另一个程序又修改该文件。下载必须停止，保留本地的新内容，不回滚已经完成的其他文件。

**实现入口**　[`SftpSidebar.tsx`](../../src/components/layout/SftpSidebar.tsx) · [`sftp-transfer.ts`](../../src/store/sftp-transfer.ts) · [`sftp.rs`](../../src-tauri/src/protocol/sftp.rs) · [`transfer.rs`](../../src-tauri/src/protocol/sftp/transfer.rs) · [`upload.rs`](../../src-tauri/src/protocol/sftp/upload.rs) · [`download.rs`](../../src-tauri/src/protocol/sftp/download.rs)
