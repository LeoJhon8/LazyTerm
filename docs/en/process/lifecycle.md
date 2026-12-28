# Lifecycle and reviews

> [简体中文](../../process/lifecycle.md) | **English** · [Development process](README.md)

## Choose a level

| Level | Scope | Minimum record |
| --- | --- | --- |
| L1 Light | Small fixes under existing rules, copy, documentation or internal changes preserving behavior | Reuse product clauses and the [short record](./requirements.md#l1) for ID, authorization, impact, checks and acceptance. An explicit unambiguous user instruction can establish G1 for that scope |
| L2 Standard | Default for features, settings, interactions and layout | Separate requirement SPEC and acceptance record. Include a prototype record for interactions. Technical design may share the requirement file |
| L3 Full | New protocols, credential or data policies, major cross-platform or cross-module changes | Dedicated requirements, design, acceptance, traceability matrix and applicable prototype or process model |

Select by actual impact. Reassess new steps, defaults, permissions or data policies. Implementation-only, documentation or noninteractive work may record G2 as N/A with reasons. New or changed interactions require prototype review. L3 can use state or sequence diagrams for nonvisual flows. Priority grants no approval exemptions.

For example, restoring a broken shortcut under existing rules can use L1 with expected behavior and regression scope. Changing how users trigger it requires L2 interaction review. Changing credential storage calls for L3 data and compatibility analysis.

## States and exit criteria

| State | Permitted work | Exit criterion |
| --- | --- | --- |
| `BACKLOG` → `SPEC_DRAFT` | Register ideas and write requirements and AC when authorized | Submit scope, impact, failure boundaries and open decisions |
| `SPEC_REVIEW` | Resolve questions and revise requirements | **G1 user approval** of the revision with no blocking decisions. Proceed to prototype or development with documented tailoring |
| `PROTOTYPING` → `PROTOTYPE_REVIEW` | Prepare isolated candidates, scenarios and limitations | **G2 user walkthrough and approval** of the revision before development. Return to prototyping for adjustments |
| `DEVELOPING` | Align product specifications, design and implementation | **G3 AI or developer review** of applicable clauses, differences, compile results and acceptance plan. Stay here for blocking errors |
| `TESTING` | Record manual checks and repeat observations | **G4 user acceptance** after required items pass, blockers close and remaining limits are disclosed. Move to `ACCEPTED` |
| `ACCEPTED` → `DONE` | Reconcile documentation and Prototype and verify integration evidence | Complete only after integration into the baseline. Stay `ACCEPTED` pending merge. Track releases separately |

**Interpreting authorization**

- “Assess first” is read-only. “Register a requirement” permits registration and drafting through review submission.
- “Requirement approved, start prototyping” approves the current requirement revision only. “Adjust the prototype” stays in prototyping. “Prototype approved, start development” approves the corresponding candidate.
- “Start testing” prepares manual acceptance once G3 is met. “This issue is fixed” confirms that recheck only. Record “Acceptance approved” at G4 for the user's stated revision and scope.
- “Continue the previous requirement” resumes the recorded stage and authority. “Commit the code” follows repository Git rules without implying approval.

## FLOW-01 through FLOW-12

- **FLOW-01** Specify product changes. **FLOW-02** Meet exit criteria before advancing. **FLOW-03** AI cannot sign G1, G2 or G4.
- **FLOW-04** Use Prototype for both demonstrations and reviews. **FLOW-05** Isolate candidates from production behavior. **FLOW-06** Follow approved specifications and prototypes.
- **FLOW-07** Trace acceptance to clauses. **FLOW-08** Reopen affected decisions only. **FLOW-09** Keep records sufficient for session recovery.
- **FLOW-10** Distinguish delivered, approved and proposed work. **FLOW-11** Document tailoring. **FLOW-12** Preserve behavior, data and trust policies without explicit authorization.

## Revisions, pause and recovery

Record the reason, clauses, old and new revisions, affected scenarios and acceptance items in `CR-xx`. Return requirement changes to `SPEC_DRAFT`, interaction changes to `PROTOTYPING` and implementation defects to `DEVELOPING`. Retain the original decisions, mark invalidated scope and repeat applicable reviews and acceptance. Open linked requirements for new behavior after archival.

For `PAUSED`, preserve the previous stage, blocker and resumption conditions. Recheck the baseline and approvals when the user resumes. For `CANCELLED`, retain the reason, ID and history and stop. Neither state authorizes deletion.
