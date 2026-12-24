# 凭据、持久化与配置同步

> **简体中文** | [English](../en/spec/data.md) · [SPEC 总览](../../SPEC.md) · [工作区](./workspace.md) · [连接](./connections.md) · [AI](./ai.md) · [数据联动](./change-impact.md#link-09) · [凭据联动](./change-impact.md#link-04)

[保险库](#vault-01) · [凭据编辑](#vault-02) · [存储范围](#data-01) · [备份与清空](#data-02) · [Git 同步](#data-03)

## VAULT-01

**保险库生命周期。** 密码、私钥正文、私钥口令和 API Key 作为敏感字段用 AES-GCM 加密。默认模式启动时自动解锁。可选主密码模式通过 PBKDF2-SHA-256 派生密钥，启动后先处于锁定状态，只公开元数据。解锁成功后本次运行可使用凭据。密码错误或数据损坏不能触发自动清空。

保险库写操作串行执行。保存成功再发布新状态。旧版明文凭据在初始化时迁移，旧会话内联秘密在解锁后迁移为引用，迁移期间已经改动的配置不能被旧结果覆盖。用户明确确认“忘记密码并清空凭据”后重建空的默认保险库，保留会话配置，原引用可能失效。

## VAULT-02

**引用与修改范围。** 会话树、模板和固定标签通过 `credentialId` 引用保险库。创建连接时才解析临时配置。可复用的共享凭据与连接专用凭据分开管理。API Key 和连接专用凭据不进入通用登录凭据列表。

| 操作 | 写入结果 |
| --- | --- |
| 选择已存共享凭据 | 保存引用，不把解密后的值回填到普通存储 |
| 保存手动输入的 SSH、RDP、VNC 秘密 | 先写专用凭据再保存引用。固定标签或保存模板也可能产生专用凭据 |
| 编辑已有连接的专用秘密 | 仅当原配置仍引用它且无其他配置、模板或活动会话引用时可原位替换。写入前再次确认引用条件，否则另建 |
| 编辑 RDP / VNC 的手动密码 | 支持更换、清空或改用共享凭据。保留原值时沿用引用，清空后不得重新回填旧密码 |

**显示已存密码**默认关闭。SSH、RDP 和 VNC 共用 `allowSavedPasswordReveal`。开启、保险库已解锁且原密码可用时，用户可通过眼睛图标查看。设置存储 v15 接受旧 `allowSavedSshPasswordReveal` 并继承其值，Git 导入校验也识别旧键。此开关不授予导出明文的权限。

**验收示例**　两个配置引用同一凭据。为其中一个连接改填新密码并保存，另一个仍使用原凭据。仅打开查看开关且保险库仍锁定时不可显示原密码。

## DATA-01

**配置归属。** 正式应用以 WebView `localStorage` 为本地配置源。下表区分“数据设置”中的 JSON 备份与 Git 配置文件。Git 只收录存在的白名单键。

| 数据 | 本地键或归属 | JSON 备份 v1.0 | Git |
| --- | --- | --- | --- |
| 应用代理选择（[PLAT-03](./platform.md#plat-03)，仅模式或代理 ID） | `lazy-term-app-proxy` | 否 | 否 |
| 共享代理列表（[SSH-04](./connections.md#ssh-04)，仅配置和引用） | `terminal-sessions-v10` 中的 `proxies` | `sshProxies` | 是 |
| 会话树与模板 | `terminal-sessions-v10` | `sshProfiles` | 是 |
| 快捷命令 | `lazy-term-quick-commands` | `quickCommands` | 是 |
| 保险库文档（含 API Key 密文） | `lazy-term-credentials` | `credentialVault` | 是 |
| 应用与终端设置 | `lazy-term-settings` | 否 | 是 |
| 插槽布局 | `lazy-term-slot-config` | 否 | 是 |
| 固定标签快照、历史、连接类型顺序、后台会话缓存、排序与本机标签、AI 配置与对话、Git 路径与时间、更新提示记录 | 仅本机各自存储 | 否 | 否 |
| 活跃资源、普通标签、当前视图模式、待处理弹窗、传输任务和 AI 接管任务 | 仅运行时 | 否 | 否 |

新增字段先确定归属、默认值、版本迁移、导入校验与缺失时的处理。改变备份或同步范围必须显式调整本表与对应序列化路径。AI 配置不随 Git 迁移，但保险库中的密文会随保险库迁移。

兼容旧数据时，原 `ai-cli` 类型的会话和模板项[迁移为交互式本地终端](../../src/lib/local-terminal-migration.ts)，保留工作目录和启动命令，遵循 [CONN-04](./connections.md#conn-04) 的退出规则。

代理列表缺失时旧安装默认为空，导入缺项保留本地代理，显式空列表或清空数据会清空代理。导入校验类型、唯一 ID、主机、端口和引用格式，不接受内联代理秘密。引用对象缺失时保留引用，按 SSH-04 和 PLAT-03 阻止相应请求。旧版没有应用代理存储键时跟随系统，各用途继承应用默认。已有偏好损坏时按 PLAT-03 阻止请求，不得当作首次安装。

## DATA-02

**备份与恢复。** 导出前校验 JSON。恢复按文件提供的类别覆盖，先解析再确认，主密码保险库须用备份的主密码解锁。缺失的类别保留本地数据。具体地，空会话数组跳过，空快捷命令数组会替换为零条。恢复成功后若已配置 Git 目录，再写本地同步文件，不自动提交或推送。写文件失败须区分“恢复成功、同步失败”。

“清空数据”确认后重置会话树至根文件夹、快捷命令和保险库。与 VAULT-01 的单独清空凭据区分。不能扩大为清空所有本机设置。

## DATA-03

**Git 四个操作。** 目标文件为仓库中的 `lazy-term-config.json`。

1. 选择有效仓库只保存路径。
2. 同步文件将当前白名单项写入目标文件，不提交。写入期间拒绝重复同步。
3. 推送只暂存并提交该文件已有的变化，再推送当前分支。不重新生成文件。无新变化仍可重试上次推送。
4. 拉取执行 `git pull --rebase` 后校验并导入存在的白名单项。导入成功后刷新，当前连接会断开。仓库已更新但导入失败时单独提示，不刷新。

**共同失败边界**　导入前检查相关结构、版本、唯一 ID、父子关系、模板引用和比例、端口（CONN-01）及保险库格式。校验失败不写入。批量写本地存储时失败，逆序还原已写入的键。此回滚范围不包含此前已完成的 Git 操作。

**验收示例**　拉取的模板含非法端口时，仓库可以已经更新，本地应用配置和当前连接保持原状。仅选择仓库后直接推送不会将刚改的界面设置写入文件。

**实现入口**　[`credentials.ts`](../../src/store/credentials.ts) · [`credential-vault.ts`](../../src/lib/credential-vault.ts) · [`connection-forms.tsx`](../../src/components/dialogs/connection-forms.tsx) · [`settings.ts`](../../src/store/settings.ts) · [`configImport.ts`](../../src/services/configImport.ts) · [`gitConfig.ts`](../../src/services/gitConfig.ts) · [`DataSettings.tsx`](../../src/components/settings/DataSettings.tsx) · [`git_sync.rs`](../../src-tauri/src/protocol/git_sync.rs)
