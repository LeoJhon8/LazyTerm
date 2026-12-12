# iOS 开发说明

当前为源码适配阶段，最低部署目标为 iOS 16.4。仓库未包含生成的 Xcode 工程或签名材料。

## 从 Windows 发起云端调试构建

推送到 `main` 时，若本次推送的最后一个提交消息包含 `[ios-debug]`，会同时构建 iOS 真机和模拟器版本。普通推送跳过构建。

将工作流和 iOS 源码推送到 GitHub 默认分支后，打开 **Actions → Build iOS Debug → Run workflow**，选择包含适配代码的分支。默认 `both` 并行构建两个目标；只需要 iPhone 安装包时选 `device`，可节省 macOS 运行时间。

流程在 GitHub 托管的 macOS 环境中生成 Xcode 工程并调用 Tauri。无需配置 Apple 签名密钥。打开运行详情页，在 **Artifacts** 下载对应压缩包并解压：

| 目标 | 文件 | 用途 |
| --- | --- | --- |
| `device` | `LazyTerm-iOS-arm64-unsigned.ipa` | ARM64 真机包，需另行有效签名和设备授权，不能直接安装 |
| `simulator` | `LazyTerm-iOS-simulator.zip` | 再解压得到 Apple Silicon Mac 的 iOS 模拟器应用，不能在 Windows 或 iPhone 上运行 |

产物保留 14 天。两个目标互不阻塞；进入项目准备阶段后，即使编译失败也会尝试上传各自的 `LazyTerm-iOS-<目标>-logs`。若失败发生在环境安装阶段，直接查看失败步骤的 Actions 日志。

流程不会启动模拟器、发布 GitHub Release 或上传 TestFlight。构建成功不代表真机功能已确认。

## 在 Mac 上本地开发（可选）

准备 Xcode（含 iOS SDK 和模拟器）、CocoaPods、Node.js 22 和 Rust stable。在仓库根目录执行：

```sh
npm ci
rustup target add aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios
npm run tauri -- ios init
npm run ios:icons
```

每次重新初始化 Xcode 工程或更换 LazyTerm 图标后，在 Mac 上运行 `npm run ios:icons`。云端构建已自动执行这一步。图标来源和背景色由 `src-tauri/icons/icon-manifest.json` 指定。

首次初始化后在 `src-tauri/gen/apple` 中打开 Xcode 工程，检查 Deployment Target、应用图标和局域网访问说明。真机签名需要选择自己的开发团队，并确认 `com.lazyterm` 可供该团队使用。如需变更标识符，在初始化前调整 `src-tauri/tauri.ios.conf.json`。不要将个人证书或签名密钥提交到仓库。

日常开发使用 `npm run tauri -- ios dev`。真机调试时，设备需要能够访问 Mac 上的 Vite 服务。连接局域网 SSH 服务器时需允许本地网络访问。

## 功能边界

移动端使用 SSH 界面。可从连接列表管理并附着远端 tmux 会话；没有启用自动重连或自动创建 tmux 会话。切入后台后 iOS 可能挂起应用，普通 SSH 连接可能断开。iOS 不使用 Android 的常驻服务、返回键或 APK 更新机制。
