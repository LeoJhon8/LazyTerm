# LazyTerm development process

> [简体中文](../../process/README.md) | **English** · [SPEC](../../../SPEC_EN.md#core-07) · [Documentation](../README.md)

Manage one requirement at a time through **SPEC → Prototype → Development → Testing**. Use L2 by default. The Chinese product SPEC on the main branch governs existing behavior. Existing features need no retrospective records or approvals. Answer requests for an assessment or proposal in chat.

## Getting started

| Task | Action | Template to copy |
| --- | --- | --- |
| Start or resume | Use the [lifecycle](./lifecycle.md) to identify level, state and authority. Record changes to the baseline under [requirements](./requirements.md) | [Requirement SPEC](./templates/SPEC.md) |
| Review the experience | Show actions, failures and recovery in the [prototype](./prototype.md). Identify gaps requiring real environments | [Prototype review](./templates/PROTOTYPE.md) |
| Implement the approved design | Follow [development](./development.md) to align product clauses, implementation and checks | [Technical design](./templates/DESIGN.md) |
| Accept and archive | Follow [acceptance](./acceptance.md) to record user observations, defects, regression coverage and delivery evidence | [Manual acceptance](./templates/ACCEPTANCE.md) |

## Responsibilities

The user decides scope, interactions and final acceptance. AI handles analysis, records, authorized implementation, review and compile checks. Hand off the requirement ID, stage, completed work, verification gaps, open decisions and next action. See [AGENTS.md](../../../AGENTS.md) for execution limits and the [development workflow](../developer/development-workflow.md) for tools and commands.

**The prototype doubles as the Demo.** Use [LazyTerm Prototype](../prototype.md) for both product demonstrations and local requirement previews. Isolate candidates under [PROTO-02](../spec/prototype.md#proto-02) and retire duplicate entries at delivery.
