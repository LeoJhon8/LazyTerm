# 平台范围、更新与发布

> **简体中文** | [English](../en/spec/platform.md) · [SPEC 总览](../../SPEC.md) · [连接](./connections.md) · [远程桌面](./remote-desktop.md) · [移动端联动](./change-impact.md#link-11) · [原生联动](./change-impact.md#link-12) · [发布联动](./change-impact.md#link-13)

[平台范围](#plat-01) · [Android](#plat-02) · [更新检查](#rel-01) · [发布与镜像](#rel-02)

## PLAT-01

**可用范围。** 先根据平台筛选入口，再按底层实际能力执行。桌面提供多协议工作区、SFTP、AI、配置备份和 Git 同步。移动端聚焦 SSH，不开放本地 Shell、Telnet、串口、RDP、VNC、SFTP、桌面分屏与模板、AI 或 Git 同步。

| 平台 | 交付范围 | 应用内更新包 |
| --- | --- | --- |
| Windows x64 | NSIS 与 MSI，支持两种 RDP 后端 | `.exe` |
| macOS Apple Silicon | DMG，FreeRDP | `.dmg` |
| Linux | 从源码构建，图形协议依赖原生库 | 不支持 |
| Android 7.0+（API 24）ARM64 | `com.lazyterm` 签名 APK，x86_64 仅供模拟器调试 | 按架构选择 `.apk` |
| iOS / iPadOS | SSH 适配中，可手动构建未签名真机与模拟器产物，未正式分发 | 不支持 |

- 移动端标签只能在标签栏内排序。拖出标签栏不预览或创建分屏，栏外释放取消排序。已有分屏的最大化（移到独立标签）和关闭按钮在标题栏常显，触控目标至少 44px，不覆盖终端。
- Android 与 iOS 历史行共用至少 44px 的命令区和独立的更多按钮。轻触命令发送，长按或点更多只打开菜单。iOS 菜单仅保留发送到全部和删除，沿用原有确认和面板关闭规则。复制、编辑后执行、添加快捷命令仅在 Android 历史菜单提供。

## PLAT-02

**Android。** 支持 SSH 配置、多标签、历史、快捷命令、主题、字号和可定制按键栏。历史、快捷命令入口、按键栏与 SSH 后台服务默认开启。系统返回优先处理临时浮层、内页、弹窗和面板。根页面首次返回提示，2 秒内再次返回尝试将应用移到后台。

后台服务开启时，按建连中、认证中、已连接、重连中的 SSH 数量维护前台服务。关闭开关时上报零个。退到后台后，断线重连、恢复或最终失败可发系统通知。后台服务、远端 tmux 与自动重连各自独立。后台返回首页重播一次 Logo 动效，减少动态效果时保持静止。

## REL-01

**发现更新。** 支持的平台启动 30 秒后检查上次自动检查时间，未满 24 小时则跳过。请求前记录时间，失败保持静默。同版本不重复自动提醒。用户可从关于页面手动检查并发起下载或安装。

1. 先请求 GitHub 最新 Release，匹配系统安装包并探测附件可达性，再查询 Gitee Release 页面。源请求超时为 5 秒。
2. 双方均可用时按三段数字比较版本，选择较新者，同版本选 GitHub。只有一个来源可用则用它。两者都不可用时返回错误。仅候选版本高于本机版本时报告可更新。
3. Android 的 GitHub 安装包若取得匹配的 SHA-256 值，下载时校验，不匹配则失败。安装交给系统安装器。不能把可选的校验描述为所有平台和来源都有强制校验。

## REL-02

**发布与镜像。** GitHub 是发布上游。自动生成版本时采用最近提交的 UTC 时间，无 Git 元数据时回退到当前 UTC 时间。发布 Tag 为 `v` 加三段数字版本，必须与 `package.json`、`package-lock.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` 和 `src-tauri/tauri.conf.json` 一致。

发布工作流先校验、准备草稿，汇总 Windows、macOS、Android 产物，生成 `SHA256SUMS.txt` 和来源证明后公开。已公开资产不覆盖。Gitee 工作流仅单向推送 `main`，不自动复制 Tag 或发布资产。应用查询 Gitee 与仓库镜像是独立行为。

安装包文件名保留 `LazyTerm`、三段版本号和平台架构，具体格式见[发布流程](../developer/release-process.md)。Windows 安装、卸载向导与快捷方式沿用斜切品牌标志。Android 正式包使用固定发布密钥，签名材料不进入仓库。

**验收示例**　即使 GitHub 可达，若 Gitee 有更新的有效安装包，应用选择 Gitee。两者版本相同则选 GitHub。Linux 不触发自动检查。

**实现入口**　[`platform.ts`](../../src/lib/platform.ts) · [`useAndroidSshBackground.ts`](../../src/hooks/useAndroidSshBackground.ts) · [`useUpdateNotification.ts`](../../src/hooks/useUpdateNotification.ts) · [`update-config.ts`](../../src/config/update-config.ts) · [`updateService.ts`](../../src/services/updateService.ts) · [`updater.rs`](../../src-tauri/src/protocol/updater.rs) · [`update-version.js`](../../scripts/update-version.js) · [`release.yml`](../../.github/workflows/release.yml) · [`mirror-gitee.yml`](../../.github/workflows/mirror-gitee.yml)
