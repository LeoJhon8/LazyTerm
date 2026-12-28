<h1 align="center"><img src="../src-tauri/icons/LazyTerm.svg" width="40" height="40" align="middle" alt="">&nbsp;LazyTerm 文档</h1>

<p align="center">
  <a href="../README.md">项目首页</a> &nbsp;·&nbsp;
  <a href="#用户文档">用户文档</a> &nbsp;·&nbsp;
  <a href="../SPEC.md">项目 SPEC</a> &nbsp;·&nbsp;
  <a href="#开发者文档">开发者文档</a> &nbsp;·&nbsp;
  <a href="./en/README.md">English</a>
</p>

首次使用请从[快速开始](./user/getting-started.md)了解安装和连接步骤。功能摘要与构建命令见[项目首页](../README.md)。

## 用户文档

| 文档 | 内容 |
| --- | --- |
| [快速开始](./user/getting-started.md) | 获取应用、源码运行、首次使用和数据边界 |
| [功能说明](./user/features.md) | 协议、[SSH 代理](./user/features.md#ssh-代理)、[应用代理](./user/features.md#应用代理)、工作区、终端、文件传输、AI 和配置同步 |
| [快捷键](./user/shortcuts.md) | 全局和终端快捷操作 |
| [常见问题](./user/troubleshooting.md) | 连接、凭据、SFTP、原生依赖和开发环境排查 |

## 项目 SPEC

[SPEC 总览](../SPEC.md) 管理产品规则。[CORE-07](../SPEC.md#core-07) 区分候选需求与正式产品条款，正式实现前先更新中文产品规格和英文镜像。

| 主题 | 相关分册 |
| --- | --- |
| 全局联动 | [CORE-06 修改规则](../SPEC.md#core-06) · [全局联动修改清单](./spec/change-impact.md) · [连接表单联动](./spec/change-impact.md#link-01) |
| 界面 | [前端设计规范](./spec/frontend-design.md) · [设计验收场景](./spec/frontend-design.md#验收场景) |
| 会话 | [工作区与布局](./spec/workspace.md) · [连接与重连](./spec/connections.md) |
| 交互 | [字符终端](./spec/terminal.md) · [远程桌面](./spec/remote-desktop.md) |
| 数据 | [文件传输](./spec/sftp.md) · [凭据与配置同步](./spec/data.md) |
| 桌面原型 | [演示、预览与隔离](./spec/prototype.md) · [启动与操作指南](./prototype.md) |
| 其他 | [AI 对话与会话接管](./spec/ai.md) · [平台与发布](./spec/platform.md) |

## 开发者文档

| 文档 | 内容 |
| --- | --- |
| [架构设计](./developer/architecture.md) | 工作区与会话模型、连接编排、Tauri IPC、Rust 后端和持久化边界 |
| [Linux Agent](./developer/linux-agent.md) | 后台会话列表与命名、命令行、内置安装与 ARM64、ARMv7、x86_64 打包，见 [SSH-05](./spec/connections.md#ssh-05) |
| [SSH 会话共享、协作与移交（设计草案）](./developer/ssh-session-collaboration.md) | Agent 优先的实施计划、历史输出、内网网关与独立移交 |
| [Windows 开发环境](./developer/development-setup-windows.md) | Windows 工具链、原生依赖、环境变量与初始化脚本 |
| [iOS 开发说明](./developer/ios.md) | 真机与模拟器构建、签名和调试 |
| [开发管理规范](./process/README.md) | [生命周期与评审](./process/lifecycle.md) · [需求](./process/requirements.md) · [原型](./process/prototype.md) · [开发](./process/development.md) · [人工验收](./process/acceptance.md) |
| 需求模板 | [需求 SPEC](./process/templates/SPEC.md) · [原型评审](./process/templates/PROTOTYPE.md) · [技术设计](./process/templates/DESIGN.md) · [验收记录](./process/templates/ACCEPTANCE.md) |
| [开发工作流](./developer/development-workflow.md) | 日常命令、验证规则、协议扩展和双语文档维护 |
| [发布流程](./developer/release-process.md) | 版本同步、GitHub Release 门禁、Gitee 单向镜像、校验和与来源证明 |
| [RDP 架构](./developer/rdp-architecture.md) | FreeRDP、MsTscAx sidecar、连接状态和性能路径 |
| [视图模式](./developer/view-modes.md) | `normal`、`focus`、`immersive` 的状态与布局规则 |
| [依赖许可证审计](./developer/dependency-license-audit.md) | 已执行的 npm、Cargo 和原生依赖许可证基线 |
| [仓库公开前检查清单](./developer/public-release-checklist.md) | 许可证、敏感信息、社区设置和发布完整性 |

## 维护规则

- `docs/user/` 面向使用者，避免依赖内部实现才能理解的说明。
- `docs/developer/` 面向维护者，记录架构边界、构建依赖和变更约束。
- `docs/en/` 镜像产品、开发和流程文档及模板，新增或修改时同步英文版和两份索引。`docs/requirements/` 内部档案按[需求管理](./process/requirements.md)维护。
- 历史审计、发布清单等记录应保留实际执行日期，不应仅因翻译或排版修改而刷新日期。
