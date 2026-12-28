# Prototype management

> [简体中文](../../process/prototype.md) | **English** · [Development process](README.md)

**Entry**　G1 approval with a prototype in scope. Link the approved revision in the [prototype record](./templates/PROTOTYPE.md). Read [UI-01 through UI-10](../spec/frontend-design.md) and [LINK-10 through LINK-12](../spec/change-impact.md#link-10).

1. **Select scenarios.** Start with user actions. For each `SC-xx`, record FR, AC, entry, actions, feedback, exit and reset. Cover applicable initial, empty, loading, success, error, cancellation, disabled, boundary, recovery and combined states. Check themes, languages, long text, keyboard, touch and platform differences.
2. **Isolate candidates.** The prototype doubles as the Demo. Use the [Prototype entry and substitute services](../prototype.md). Offer candidates in local development under [PROTO-02](../spec/prototype.md#proto-02). Document access to the candidate revision and return to the shipped demonstration. Reuse layout, components and tokens. Keep candidate UI isolated. Preserve production defaults, business paths, existing shared component behavior and real settings.
3. **Declare limits.** Use sanitized demonstration data and keep real protocols, file transfers and external services disconnected. Existing desktop window and clipboard operations still involve the host. SFTP has a separate sidebar. Verify real remote behavior, native capabilities and mobile platforms separately. Report isolation gaps first and claim only demonstrated coverage.
4. **Submit G2.** Give the user the revision, entry, scenarios, differences and open questions for walkthrough and explicit approval. Review revised interactions again. Follow the [rollback rules](./lifecycle.md) for scope changes. A demonstration cannot establish real G4 outcomes.

**Delivery**　After approval, extract shared UI during development and connect demonstration and production state separately. At archival, reconcile the shipped demonstration, retain useful scenarios and retire superseded candidates. Use Git for history.
