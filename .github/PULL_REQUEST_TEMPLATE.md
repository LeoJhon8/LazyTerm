## 修改说明

请简要说明本次修改以及用户可见的行为变化。

按[开发管理规范](https://github.com/LeoJhon8/LazyTerm/blob/main/docs/process/README.md)关联需求编号与记录、流程级别和当前阶段。列出 G1 至 G4 的实际进度、评审版本、裁剪依据和待确认项。

## 项目 SPEC

请链接 [SPEC](https://github.com/LeoJhon8/LazyTerm/blob/main/SPEC.md) 中涉及的分册和条款编号，说明触发条件、预期结果与需要保持的行为。

按 [CORE-06 联动清单](https://github.com/LeoJhon8/LazyTerm/blob/main/docs/spec/change-impact.md) 列出相关 `LINK` 编号、已同步的入口、保持不变或不适用的入口及原因。在下方验证情况中注明实际检查和未验证范围。

涉及界面时，请列出适用的[前端设计条款](https://github.com/LeoJhon8/LazyTerm/blob/main/docs/spec/frontend-design.md)。按 UI-09、LINK-10 说明涉及的操作与状态、复用或保留差异的依据，以及状态叠加和退出时的表现。注明桌面和触屏入口的核对结果及未验证范围。

- [ ] 第一处修改符合当前阶段的中文 SPEC 要求，正式开发前已同步产品 SPEC 英文镜像（如适用）
- [ ] 已从变更对象反查使用方、独立实现和局部覆盖，再用联动清单查漏，并同步更新变化的规则、适用边界或引用
- [ ] 已按条款核对正常与异常路径，并同步受影响的中英文文档

## 相关问题

关联 Issue：

## 验证情况

按实际执行情况勾选。分列开发检查、用户验收与复验结果、阻断项和未验证范围。未执行项保留未勾选并说明原因。

- [ ] 已运行 `npm run lint`
- [ ] 已运行 `.\node_modules\.bin\tsc -p tsconfig.app.json --noEmit`
- [ ] 已运行 `cargo check --manifest-path .\src-tauri\Cargo.toml`
- [ ] 已说明尚未验证的范围

## 提交确认

- [ ] 修改不包含凭据、真实连接信息、个人数据或不必要的构建产物
- [ ] 新增依赖或二进制文件的许可证与 GPL-3.0-or-later 兼容，并已更新第三方声明
- [ ] 我有权提交这些内容，并同意按项目许可证分发贡献
