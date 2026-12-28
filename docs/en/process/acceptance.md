# Manual acceptance and archival

> [简体中文](../../process/acceptance.md) | **English** · [Development process](README.md)

After G3, use the [manual acceptance template](./templates/ACCEPTANCE.md). AI prepares criteria, expectations and regression scope. The user performs actions and reports observations. AI records them faithfully. Follow the [verification rules](../../../AGENTS.md#验证约定). Keep records to prose and evidence references. Never create or run test code.

## Record results

- Cover functionality FT, interactions UI, exceptions EX, boundaries BD, regression RG, compatibility CP, data DT and performance PF as applicable. Identify environment, revision, prerequisites, actions, observable outcomes and required scope. Link IDs such as `FT-01` to AC and UI items to prototype scenarios.
- Start at `PENDING`. Record user-confirmed passes as `PASS`, mismatches as `FAIL`, unmet prerequisites as `BLOCKED`, fixes awaiting recheck as `RETEST`, and justified exclusions as `N/A`. Unverified work remains visible. Preserve dates, confirmation source, revision and prior results.
- Link each `DEF-xx` to the failed item, reproduction conditions, expected and observed outcomes, impact and owner. S0 covers data corruption, serious security issues or unusable applications, S1 blocked core work, S2 partial failure with a workaround, S3 minor experience issues. Record blocking status and rationale separately.
- Follow [revision rules](./lifecycle.md) to correct requirements, prototype or implementation. Repeat affected reviews and G3. Close defects after user rechecks of original failures and related regressions pass. Obtain explicit agreement and record plans for deferrals. Deferred failures retain their actual outcomes.

## G4 and archival

After required items pass and blockers close, disclose remaining limits, unverified platforms and agreed deferrals. Record `ACCEPTED` when the user explicitly approves the scope and revision. Reopen scope changes for review and preserve acceptance history.

Reconcile product rules, Prototype, implementation, bilingual documentation, traceability and open items. Record actual baseline integration evidence before setting `DONE`. Claim merges or releases only when they occur.
