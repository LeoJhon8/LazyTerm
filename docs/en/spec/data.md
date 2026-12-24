# Credentials, persistence and sync

> [简体中文](../../spec/data.md) | **English** · [SPEC index](../../../SPEC_EN.md) · [Workspaces](./workspace.md) · [Connections](./connections.md) · [AI](./ai.md) · [Data impact](./change-impact.md#link-09) · [Credential impact](./change-impact.md#link-04)

[Vault](#vault-01) · [Credential edits](#vault-02) · [Storage](#data-01) · [Backup and clearing](#data-02) · [Git sync](#data-03)

## VAULT-01

**Vault lifecycle.** Encrypt passwords, private-key content, passphrases and API keys using AES-GCM. Default mode unlocks at startup. Optional master-password mode derives a key with PBKDF2-SHA-256 and starts locked with metadata only. Unlock enables use for the current run. A wrong password or corrupt data must not automatically erase the vault.

Serialize vault writes. Publish updated state after successful persistence. Migrate legacy plaintext entries on initialization and inline profile secrets to references after unlock. Discard stale migration results for edited configurations. Explicit confirmation of the forgotten-password reset creates an empty default vault and preserves profiles whose references may now be invalid.

## VAULT-02

**References and edit scope.** Profiles, templates and pinned tabs refer to `credentialId`. Resolve temporary values when creating connections. Separate reusable credentials from session-specific entries. Exclude API keys and session-specific entries from generic login choices.

| Operation | Write behavior |
| --- | --- |
| Select a shared credential | Save the reference. Keep decrypted fields out of ordinary storage |
| Save a manually entered SSH, RDP or VNC secret | Store a session-specific entry first, then its reference. Pinning or saving a template may create such an entry |
| Edit a session-specific secret | Replace in place only while the original profile still references it and no other profile, template or active session does. Recheck before writing, otherwise create a separate entry |
| Edit a manual RDP / VNC password | Allow replacement, clearing or switching to a shared credential. Keep an unchanged reference. Never refill a deliberately cleared password |

**Revealing saved passwords** defaults to off. SSH, RDP and VNC share `allowSavedPasswordReveal`. The eye control can reveal an available original password when enabled and unlocked. Settings storage v15 inherits the previous `allowSavedSshPasswordReveal` value. Git import also recognizes the legacy key. This switch grants no plaintext export permission.

**Acceptance example**　Two profiles share one credential. Saving a new manual password for one leaves the other on its previous credential. Enabling reveal while the vault is locked does not display a saved password.

## DATA-01

**Storage ownership.** Production uses WebView `localStorage` as the local configuration source. Data settings provide separate JSON backups and Git files. Git includes only present allowlisted keys.

| Data | Key or scope | JSON backup v1.0 | Git |
| --- | --- | --- | --- |
| App proxy preferences ([PLAT-03](./platform.md#plat-03), modes or proxy IDs only) | `lazy-term-app-proxy` | No | No |
| Shared proxy list ([SSH-04](./connections.md#ssh-04), configuration and references only) | `proxies` in `terminal-sessions-v10` | `sshProxies` | Yes |
| Session tree and templates | `terminal-sessions-v10` | `sshProfiles` | Yes |
| Quick commands | `lazy-term-quick-commands` | `quickCommands` | Yes |
| Vault document including encrypted API keys | `lazy-term-credentials` | `credentialVault` | Yes |
| App and terminal settings | `lazy-term-settings` | No | Yes |
| Slot layout | `lazy-term-slot-config` | No | Yes |
| Pinned snapshots, history, type order, background session caches, ordering and local tags, AI profiles and chats, Git path and timestamps, update reminders | Separate local storage | No | No |
| Live resources, ordinary tabs, view mode, pending dialogs, transfers and AI control runs | Runtime only | No | No |

Define ownership, default, migration, validation and missing-value handling for new fields. Explicitly revise this matrix and serialization when backup or sync scope changes. AI profiles stay local, while encrypted secrets travel with the vault.

Legacy `ai-cli` sessions and template entries [migrate to interactive local terminals](../../../src/lib/local-terminal-migration.ts) with their working directory and startup command. Apply the [CONN-04](./connections.md#conn-04) exit policy.

Legacy installations start with no proxies. Missing imports preserve local proxies. An explicit empty list or clearing data removes them. Validate type, unique IDs, host, port and reference format. Reject inline proxy secrets. Keep unresolved references and block affected requests per SSH-04 and PLAT-03. Legacy installations without a preferences key follow system settings with both uses inheriting the app default. Block requests on damaged preferences per PLAT-03.

## DATA-02

**Backup and restore.** Validate before export. Parse, confirm and replace supplied categories. Unlock a protected vault with the backup's master password. Keep missing categories. Skip an empty session array, but accept an empty quick-command array as a replacement. After successful restore, write the local sync file if a Git directory is configured. Do not commit or push automatically. Report file write failure separately from successful local restore.

After confirmation, Clear Data resets profiles to the root folder, clears quick commands and resets the vault. This is distinct from the vault-only reset in VAULT-01. Preserve other local settings.

## DATA-03

**Four Git operations.** The target is `lazy-term-config.json` in the repository.

1. Choosing a valid repository stores only its path.
2. Sync File writes current allowlisted data without committing. Reject overlapping writes.
3. Push stages and commits only existing changes to that file, then pushes the current branch. It does not regenerate the file. Retry earlier pushes even without new changes.
4. Pull runs `git pull --rebase`, validates and imports supplied allowlisted data. Reload only on success, disconnecting live sessions. Report a completed pull with failed import separately and skip reload.

**Shared failure boundary**　Validate applicable structures, versions, unique IDs, parent relationships, template references and ratios, ports (CONN-01) and vault format before import. Validation failure leaves local storage unchanged. On batch storage failure, restore written keys in reverse order. This rollback excludes prior Git operations.

**Acceptance example**　An invalid port in a pulled template may leave the repository updated, but the application configuration and live connections remain intact. Selecting a repository and immediately pushing does not write recent appearance changes to the file.

**Implementation**　[`credentials.ts`](../../../src/store/credentials.ts) · [`credential-vault.ts`](../../../src/lib/credential-vault.ts) · [`connection-forms.tsx`](../../../src/components/dialogs/connection-forms.tsx) · [`settings.ts`](../../../src/store/settings.ts) · [`configImport.ts`](../../../src/services/configImport.ts) · [`gitConfig.ts`](../../../src/services/gitConfig.ts) · [`DataSettings.tsx`](../../../src/components/settings/DataSettings.tsx) · [`git_sync.rs`](../../../src-tauri/src/protocol/git_sync.rs)
