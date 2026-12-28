# Requirements

> [简体中文](../../process/requirements.md) | **English** · [Development process](README.md)

## Register and resume

1. Read [CORE-06](../../../SPEC_EN.md#core-06), [CORE-07](../../../SPEC_EN.md#core-07), the owning chapters and current implementation. Read-only discussions need no ID.
2. Check existing directories, short records and historical IDs. Assign permanent sequential IDs starting at `REQ-0001`. Retain cancelled IDs. Resolve collisions before merging parallel branches by renumbering the later registration and updating references.
3. For L2/L3 copy the [template](./templates/SPEC.md) body into `docs/requirements/REQ-NNNN/SPEC.md`. Remove template navigation and placeholder instructions. Add sibling `PROTOTYPE.md`, `DESIGN.md` and `ACCEPTANCE.md` as applicable. Create directories on demand. L1 may use the short form below.
4. The requirement SPEC or L1 record owns status. Update state, revision, approvals, open issues, next action and links to deliverables at handoff. Refresh any existing board summary. Keep internal requirements and reviews in Chinese with optional English translations. Maintain both languages for product specifications, process guides, templates and public docs.
5. Resume by matching the requested ID, branch or sole relevant record. Compare the diff with the latest approval. Resolve missing or conflicting evidence before dependent work, preserving existing work. Never infer approval.

## G1 submission

Compare proposed changes and invariants with current behavior. Check goals, exclusions, platforms, defaults, data effects, failures, recovery, impacted paths and observable AC. Group decisions for the user. Revise drafts as needed and wait for explicit approval before prototyping or production work.

## Contents and IDs

- Types are `FEATURE`, `ENHANCEMENT`, `UI`, `BUG`, `REFACTOR`, `PERFORMANCE`, `ENGINEERING` and `DOCUMENTATION`. Use P0 urgent, P1 high, P2 normal or P3 deferred.
- Cover goals, exclusions, scenarios, defaults, permissions, data effects, compatibility, platforms, failures and recovery. Separate current behavior, proposals and decisions. Exclude real hosts, user data and secrets.
- Use `FR-xx` for functionality, `BR-xx` for business rules, `NFR-xx` for nonfunctional requirements and `AC-xx` for observable criteria. Qualify cross-references as `REQ-0001/FR-01`. Retain historical IDs.
- Record affected and unchanged paths with reasons under the [impact checklist](../spec/change-impact.md). L3 maintains a matrix in the requirement SPEC, adding product clauses, scenarios, implementation, acceptance and defects as work proceeds.
- Review records identify actual date, reviewer, revision or commit, scope, decision and evidence. Keep undecided work pending. Partial approval covers only the accepted scope.

## L1

Append this form to `docs/requirements/L1.md` as needed. When reusing a product clause, update the Chinese clause and English mirror under CORE-07 first. Authorization covers the explicit request only.

```markdown
### REQ-NNNN Title
- Type / priority / state / revision / baseline
- Owner / LINK / scope and invariants / failures / AC
- G1 user direction and date / G2 decision or reason for N/A
- G3 checks and limits / G4 observations, reviewer and date
- Changes, defects and rechecks / gaps / next step / integration evidence
```
