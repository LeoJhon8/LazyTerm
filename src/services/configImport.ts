import { tCurrent } from "@/i18n";
import { isProxyId, isSshProxy, type SshProxy } from "@/lib/ssh-proxy";
import { isNetworkPort } from "@/lib/network-port";
import { appStorage } from "@/services/appStorage";
import { CREDENTIAL_VAULT_STORAGE_KEY, serializeVaultDocument } from "@/lib/credential-vault";
import { restoreWithVault, useCredentialsStore } from "@/store/credentials";
import { normalizeQuickCommands, useQuickCommandsStore, type QuickCommand } from "@/store/quick-commands";
import { prepareProfileImport, useSshProfilesStore, type SessionNode, type StoredSessionNode } from "@/store/ssh-profiles";
import type { CredentialVaultDocument } from "@/types/credential";
import { migrateProfileCredentials } from "./credentialProfileMigration";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function requireValid(condition: unknown): asserts condition {
  if (!condition) throw new Error(tCurrent("无效的导入文件格式"));
}

function hasUniqueIds(entries: unknown[]): entries is Array<Record<string, unknown> & { id: string }> {
  const ids = new Set<string>();
  for (const entry of entries) {
    if (!isRecord(entry) || typeof entry.id !== "string" || !entry.id || ids.has(entry.id)) return false;
    ids.add(entry.id);
  }
  return true;
}

function isEncrypted(value: unknown): boolean {
  if (!isRecord(value) || typeof value.iv !== "string" || typeof value.ciphertext !== "string") return false;
  try {
    return atob(value.iv).length === 12 && atob(value.ciphertext).length >= 16;
  } catch {
    return false;
  }
}

export function parseVault(value: unknown): CredentialVaultDocument {
  requireValid(isRecord(value) && value.version === 1 && isEncrypted(value.verifier));
  requireValid(value.mode === "default" || value.mode === "master");
  if (value.mode === "master") {
    const kdf = value.kdf;
    requireValid(isRecord(kdf) && kdf.algorithm === "PBKDF2-SHA-256"
      && typeof kdf.salt === "string" && kdf.salt.length > 0
      && typeof kdf.iterations === "number" && Number.isSafeInteger(kdf.iterations) && kdf.iterations > 0);
  }
  requireValid(Array.isArray(value.credentials) && hasUniqueIds(value.credentials));
  for (const entry of value.credentials) {
    requireValid(isRecord(entry) && typeof entry.name === "string" && isEncrypted(entry.secret)
      && (entry.type === "password" || entry.type === "ssh-key" || entry.type === "api-key")
      && typeof entry.createdAt === "number" && typeof entry.updatedAt === "number");
  }
  return value as unknown as CredentialVaultDocument;
}

const protocols = new Set(["ssh", "local", "rdp", "vnc", "telnet", "serial", "ai-cli"]);

function validateSession(type: string, config: unknown, name: string) {
  requireValid(protocols.has(type) && isRecord(config));
  for (const key of ["nickname", "username", "cwd", "shell", "startupCommand", "credentialId"]) {
    requireValid(config[key] == null || typeof config[key] === "string");
  }
  if (type === "serial") {
    requireValid(typeof config.port === "string" && typeof config.baudRate === "number");
  } else if (type === "ai-cli") {
    requireValid(typeof config.command === "string" && (config.args === undefined
      || (Array.isArray(config.args) && config.args.every((item) => typeof item === "string"))));
  } else if (type !== "local") {
    requireValid(typeof config.host === "string");
    if (!isNetworkPort(config.port)) {
      throw new Error(tCurrent("会话“{name}”的端口无效，请填写 1 到 65535 之间的整数。", { name }));
    }
    if (type === "ssh") {
      requireValid((config.proxyId === undefined || isProxyId(config.proxyId)) && config.proxy === undefined);
      requireValid(config.authType === "password" || config.authType === "privateKey");
    }
  }
}

function validateTemplate(config: Record<string, unknown>, templateName: string) {
  requireValid(Array.isArray(config.sessions) && config.sessions.length > 0);
  const keys = new Set<string>();
  for (const session of config.sessions) {
    requireValid(isRecord(session) && typeof session.key === "string" && !!session.key
      && typeof session.title === "string" && typeof session.type === "string" && !keys.has(session.key));
    if (session.type === "local") {
      validateSession(session.type, session.config ?? {}, session.title);
    } else {
      requireValid(isRecord(session.config));
      const field = session.type === "ai-cli" ? "aiCliConfig" : `${session.type}Config`;
      validateSession(session.type, session.config[field], `${templateName} / ${session.title || session.key}`);
    }
    keys.add(session.key);
  }
  requireValid(config.focusedSessionKey == null
    || (typeof config.focusedSessionKey === "string" && keys.has(config.focusedSessionKey)));
  const pending = [config.rootNode];
  while (pending.length) {
    const node = pending.pop();
    requireValid(isRecord(node));
    if (node.type === "leaf") {
      requireValid(typeof node.sessionKey === "string" && keys.delete(node.sessionKey));
    } else {
      requireValid(node.type === "split" && Array.isArray(node.children) && node.children.length === 2
        && (node.direction === "horizontal" || node.direction === "vertical")
        && typeof node.ratio === "number" && node.ratio > 0 && node.ratio < 1);
      pending.push(...node.children);
    }
  }
  requireValid(!keys.size);
}

export function parseProfiles(value: unknown): SessionNode[] {
  requireValid(Array.isArray(value) && hasUniqueIds(value));
  for (const node of value) {
    requireValid(isRecord(node) && typeof node.name === "string" && typeof node.type === "string"
      && (node.parentId == null || typeof node.parentId === "string"));
    if (node.type === "folder") continue;
    requireValid(!node.isRoot && isRecord(node.config));
    if (node.type === "workspace-template") {
      validateTemplate(node.config, node.name || node.id);
    } else {
      validateSession(node.type, node.config, node.name || node.id);
    }
  }
  if (!value.length) return [];
  const nodes = prepareProfileImport(value as StoredSessionNode[]);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  requireValid(byId.size === nodes.length && nodes.filter((node) => node.isRoot).length === 1);
  const checked = new Set<string>();
  for (const node of nodes) {
    const path = new Set<string>();
    let current = node;
    while (current.parentId !== null && !checked.has(current.id)) {
      requireValid(!path.has(current.id));
      path.add(current.id);
      const parent = byId.get(current.parentId);
      requireValid(parent?.type === "folder");
      current = parent;
    }
    for (const id of path) checked.add(id);
  }
  return nodes;
}

export function parseCommands(value: unknown): QuickCommand[] {
  requireValid(Array.isArray(value) && hasUniqueIds(value));
  const commands = normalizeQuickCommands(value);
  requireValid(commands.length === value.length);
  return commands;
}

export function parseProxies(value: unknown): SshProxy[] | undefined {
  if (value === undefined) return;
  requireValid(Array.isArray(value) && hasUniqueIds(value) && value.every(isSshProxy));
  return value;
}

export function parseBackup(json: string) {
  const data: unknown = JSON.parse(json);
  requireValid(isRecord(data) && data.version === "1.0");
  const nodes = data.sshProfiles === undefined ? undefined : parseProfiles(data.sshProfiles);
  const commands = data.quickCommands === undefined ? undefined : parseCommands(data.quickCommands);
  const vault = data.credentialVault == null ? undefined : parseVault(data.credentialVault);
  const proxies = parseProxies(data.sshProxies);
  requireValid(nodes?.length || commands || vault || proxies);
  return { nodes, commands, vault, proxies };
}

export type Backup = ReturnType<typeof parseBackup>;

// Storage writes are synchronous. Restore the exact original serialization on failure.
export function writeConfig(entries: Map<string, string>) {
  const previous = new Map<string, string | null>();
  try {
    for (const [key, value] of entries) {
      const original = appStorage.getItem(key);
      appStorage.setItem(key, value);
      previous.set(key, original);
    }
  } catch (error) {
    for (const [key, original] of [...previous].reverse()) {
      if (original === null) appStorage.removeItem(key);
      else appStorage.setItem(key, original);
    }
    throw error;
  }
}

export async function restoreBackup({ nodes, commands, vault, proxies }: Backup, password: string) {
  const entries = new Map<string, string>();
  if (nodes?.length || proxies) {
    const { name, version } = useSshProfilesStore.persist.getOptions();
    requireValid(name);
    const current = useSshProfilesStore.getState();
    const state = { nodes: nodes?.length ? nodes : current.nodes, proxies: proxies ?? current.proxies };
    entries.set(name, JSON.stringify({ state, version }));
  }
  if (commands) {
    const { name, version } = useQuickCommandsStore.persist.getOptions();
    requireValid(name);
    entries.set(name, JSON.stringify({ state: { commands }, version }));
  }
  if (vault) entries.set(CREDENTIAL_VAULT_STORAGE_KEY, serializeVaultDocument(vault));
  await restoreWithVault(vault, password, () => {
    writeConfig(entries);
    // Both stores use synchronous local storage. Do not publish partially written data.
    if (nodes?.length || proxies) void useSshProfilesStore.persist.rehydrate();
    if (commands) void useQuickCommandsStore.persist.rehydrate();
  });
  if (useCredentialsStore.getState().status === "unlocked") await migrateProfileCredentials();
  return (nodes?.length ?? 0) + (proxies?.length ?? 0) + (commands?.length ?? 0) + (vault?.credentials.length ?? 0);
}
