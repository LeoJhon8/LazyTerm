# Desktop prototype

> [简体中文](../../spec/prototype.md) | **English** · [Index](../../../SPEC_EN.md) · [Platforms](./platform.md#plat-01) · [UI](./frontend-design.md#ui-09) · [Impact](./change-impact.md#link-12)

## PROTO-01

**Entry points and isolation.** LazyTerm Prototype provides only `dev:prototype`, `build:prototype`, `tauri:dev:prototype` and `tauri:build:prototype`. Use `prototype` for the mode, source directory, configuration, script and Cargo feature. Use port 5174, desktop identifier `com.lazy.term.prototype`, distributed executable `lazyterm-prototype` and outputs `dist-prototype` and `src-tauri/target-prototype`. Remove old entry points. Never migrate, delete or fall back to old data or artifacts. Installed, regular Dev and mobile apps exclude prototype controls, scenario data and candidates.

Simulate configuration, commands, connections, files and notifications in memory for every address. Never use real authentication, devices, business files, Git, AI, updates, external services or system notifications. Retain window controls and user-initiated text clipboard actions. Never read or clear the clipboard automatically. Use sample data and never request real secrets.

## PROTO-02

**Modes and candidates.** Start in Product demo. Reserve space for a bar showing the name, mode, environment, memory notice and reset even with controls collapsed. Only local prototype development can select one candidate from a versioned list. Show requirement ID, name, revision, scenarios and simulation limits. Keep the ID and revision visible in preview and allow returning to Product demo. Explain empty, missing, conflicting or unavailable options. Never substitute another candidate, load external code or block the base demo.

Apply UI-09/10 to both languages, themes, keyboard handling, focus and minimum desktop size. Under [CORE-07](../../../SPEC_EN.md#core-07), compare manual paths with candidate changes in the review revision (SC-05). Promote reviewed scenarios into Product demo for acceptance and remove duplicates. Delivery requires user acceptance. Default distribution excludes candidate code and data.

## PROTO-03

**Workspace lifecycle.** Desktop ENV-01 opens the welcome page with only the tree root. Default ENV-02 offers three simulated hosts without connecting. Ordinary refresh and restart restore Product demo in ENV-02. One-click reset clears temporary data and retains the valid mode, revision and environment.

Before changing mode, requirement or environment, show source, destination, session count, transfers and data loss. Preserve the workspace when browsing, reselecting, cancelling, pressing Esc or detecting an unavailable target before switching. Confirm once and recreate the workspace. Sessions, retries, transfers, timers, listeners and late results cannot cross workspaces. After cleanup, explain any failure and data loss. Allow retry or return to a clean Product demo. Even base load failures must offer retry without falling back to real services.

## PROTO-04

**Scenario controls.** Group scenarios by module. Show prerequisites, targets, actions, outcomes, exits and simulation limits. Require an explicit action on a specific target. Explain recovery and allow retry. Identify the active scenario. Dismissing its marker preserves the workspace and user actions. Avoid duplicate tasks. Retain manual paths, tabs, splits, search, shortcuts and simulated local terminals.

| Scenario | Action and outcome | Limits |
| --- | --- | --- |
| SC-01 | Open `web.demo` in ENV-02 and run `help` or `ls` | Reuse the scenario session until closed |
| SC-02 | Open `auth-failed.demo` in ENV-02 and see authentication rejected in that session | No automatic retry. Close or explicitly retry |
| SC-03 | Interrupt one selected connected simulated SSH session and follow existing recovery | Guide users to connect first. Preserve pending input and stop recovery on close. Retain manual `demo-disconnect` |
| SC-04 | Open virtual SFTP for `web.demo` or `database.demo` in ENV-02. Start a sample upload or simulated download manually and observe progress and outcome | Collapsing keeps transfers active. Block target changes during transfers. Cancellation creates no file. Uploads stay on that host and downloads never write locally |
