# Requirement SPEC template

> [简体中文](../../../process/templates/SPEC.md) | **English** · [Development process](../README.md)

Copy the body below and replace placeholders. Keep IDs stable. List unresolved decisions explicitly. Store evidence in stage documents and summarize status here.

---

# REQ-NNNN [Title]

| Attribute | Value |
| --- | --- |
| Type / priority / level and rationale | [type] / [P0–P3] / [L1–L3] |
| State / revision / product baseline | SPEC_DRAFT / [revision] / [branch and commit] |
| Related requirements / artifacts | [IDs and relative paths] |
| Handoff / decisions or blockers / next step | [actual date, completed work, owner and authorized actions] |
| Previous state and resumption conditions / cancellation reason | [if applicable] |

## Background and scope

- Actor, scenario and current behavior
- Goal and observable outcome
- Platforms, scope, exclusions and invariants
- Open decisions, impact and options

## Proposed rules

| ID | Trigger / actor | Behavior, defaults and transitions | Failure, cancellation, recovery and limits |
| --- | --- | --- | --- |
| FR-01 | [scenario] | [capability] | [exit state] |
| BR-01 | [condition] | [permissions, data effects, compatibility] | [boundary] |
| NFR-01 | [environment] | [observable target] | [limit] |

## Impact and acceptance

| Owner / LINK | Entry points, consumers and independent implementations | Change or preserved differences and rationale | Platforms, reads, writes, cleanup and recovery |
| --- | --- | --- | --- |
| [IDs] | [paths] | [scope] | [impact] |

| Criterion | Requirement | Preconditions and actions | Observable outcome | Required |
| --- | --- | --- | --- | --- |
| AC-01 | FR-01 | [steps] | [include failure or cancellation outcomes] | [required or optional] |

## Traceability matrix (required for L3)

| Requirement | Product clause | SC scenario | Implementation | AC and acceptance item | DEF defect |
| --- | --- | --- | --- | --- | --- |
| FR-01 | [ID] | [ID or rationale] | [path] | AC-01 / [ID] | [if any] |

## Reviews, changes and delivery

| Gate | Revision and scope | Date, reviewer and evidence | Decision, limits and follow-up |
| --- | --- | --- | --- |
| G1 requirement | | | Pending |
| G2 prototype | | | Pending or documented omission |
| G3 development | | | Pending |
| G4 acceptance | | | Pending |

- CR-xx [reason, revisions, invalidated scope, reviews or rechecks and decisions]
- Archive [integration evidence, outstanding work, actual completion date]
