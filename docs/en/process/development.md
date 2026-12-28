# Development and G3

> [简体中文](../../process/development.md) | **English** · [Development process](README.md)

**Entry**　Check the scope and revisions for G1 and G2, or the recorded reason for omitting G2. Compare the latest implementation under [CORE-06](../../../SPEC_EN.md#core-06). Resolve baseline changes affecting approved decisions first.

1. Follow the [change sequence](../../../SPEC_EN.md#change-sequence), updating the Chinese product clauses and English mirrors first. Use the [design template](./templates/DESIGN.md) for modules, interfaces, resources, data, platforms and risks. Use a separate design for L3. Other levels can combine records.
2. Extract reusable approved UI. Connect production paths to real services and isolate demonstration state and data. Check all entry points, independent implementations, migrations, translations, user guides and Prototype.
3. Internal organization can change. Reopen the applicable [stage](./lifecycle.md) for deviations in steps, visual interaction, permissions, defaults, data operations, platform support or recovery. Preserve existing behavior pending decisions.

## G3

- Review specifications, prototype and diff by clause. Report owning IDs, `LINK` numbers, aligned entry points and preserved differences with reasons. Check cancellation, failure, recovery, legacy data and cleanup.
- Follow [AGENTS.md](../../../AGENTS.md#验证约定). Record actual review, applicable `tsc --noEmit` and `cargo check` results and coverage gaps. Preserve sanitized errors, causes, impact and relation to the change. Review text, links and bilingual alignment for documentation-only work.
- Prepare [manual acceptance](./templates/ACCEPTANCE.md) with actions and outcomes for every AC. Stay in development for unresolved blockers. G3 means readiness for user acceptance.

## Git

For major requirements, prefer one `codex/req-NNNN-description` branch across stages. Preserve reviewed revisions or commit references as needed. Use Chinese commit messages with the ID. Stage approval never triggers a commit, push, merge or release.
