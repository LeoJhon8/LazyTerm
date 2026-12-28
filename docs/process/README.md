# LazyTerm 开发管理规范

> **简体中文** | [English](../en/process/README.md) · [SPEC](../../SPEC.md#core-07) · [文档索引](../README.md)

以单个需求为单位，依次完成 **SPEC → 原型 → 开发 → 测试**。默认使用 L2。现有产品以主分支中文产品 SPEC 为准，历史功能无需补建需求或补签验收。用户只要求评估或看方案时，直接在对话中答复。

## 从哪里开始

| 当前任务 | 操作 | 可复制的模板 |
| --- | --- | --- |
| 立项或继续上次工作 | 按[生命周期](./lifecycle.md)确定级别、状态和授权范围，按[需求管理](./requirements.md)记录相对基线的变化 | [需求 SPEC](./templates/SPEC.md) |
| 评审用户体验 | 在[原型](./prototype.md)中展示操作、失败和恢复，标出真实环境差异 | [原型评审](./templates/PROTOTYPE.md) |
| 实现已确认设计 | 按[正式开发](./development.md)同步产品条款、实现和开发检查 | [技术设计](./templates/DESIGN.md) |
| 验收与归档 | 按[测试验收](./acceptance.md)记录用户观察、缺陷、回归和交付依据 | [人工验收](./templates/ACCEPTANCE.md) |

## 职责

用户决定需求范围、交互方案和最终验收。AI 负责分析、记录、按阶段实现、审查和编译检查。每次交接说明需求编号、阶段、完成项、未验证范围、待决策项及下一步。执行权限见 [AGENTS.md](../../AGENTS.md)，环境与编译命令见[开发工作流](../developer/development-workflow.md)。

**原型即 Demo。** 使用同一 [LazyTerm Prototype](../prototype.md) 提供产品演示和本地需求预览。按 [PROTO-02](../spec/prototype.md#proto-02) 隔离候选，并在交付时移除重复入口。
