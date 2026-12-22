import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { appStorage } from "@/services/appStorage";
import { checkGitRepo } from "@/services/gitService";
import { isRecord, parseCommands, parseProfiles, parseProxies, parseVault, requireValid, writeConfig } from "./configImport";
import { CREDENTIAL_VAULT_STORAGE_KEY, unlockVaultDocument } from "@/lib/credential-vault";
import { tCurrent } from "@/i18n";
import { useSettingsStore } from "@/store/settings";
import { useSshProfilesStore } from "@/store/ssh-profiles";
import { useQuickCommandsStore } from "@/store/quick-commands";

const SYNC_KEYS = [
  "lazy-term-settings",
  "terminal-sessions-v10",
  "lazy-term-quick-commands",
  "lazy-term-slot-config",
  CREDENTIAL_VAULT_STORAGE_KEY,
] as const;

function configPath(path: string) {
  return `${path.replace(/\\/g, "/")}/lazy-term-config.json`;
}

let isWriting = false;

export async function syncToGitDir(path: string): Promise<number> {
  if (isWriting) throw new Error(tCurrent("正在同步配置到本地仓库..."));
  isWriting = true;
  try {
    if (!await checkGitRepo(path)) throw new Error(tCurrent("该目录不是 Git 仓库，请先初始化"));
    const bundle: Record<string, unknown> = {};
    for (const key of SYNC_KEYS) {
      const raw = appStorage.getItem(key);
      if (raw === null) continue;
      const value: unknown = JSON.parse(raw);
      if (key === "terminal-sessions-v10") {
        requireValid(isRecord(value) && isRecord(value.state));
        parseProfiles(value.state.nodes);
        parseProxies(value.state.proxies);
      }
      bundle[key] = value;
    }
    const count = Object.keys(bundle).length;
    requireValid(count);
    await writeTextFile(configPath(path), JSON.stringify(bundle, null, 2));
    return count;
  } finally {
    isWriting = false;
  }
}

function validateSettings(state: Record<string, unknown>) {
  const defaults = useSettingsStore.getInitialState();
  let recognized = false;
  for (const [storedKey, value] of Object.entries(state)) {
    const key = storedKey === "allowSavedSshPasswordReveal" ? "allowSavedPasswordReveal" : storedKey;
    if (!Object.hasOwn(defaults, key)) continue;
    const initial = defaults[key as keyof typeof defaults];
    requireValid(typeof initial !== "function");
    if (initial === null) requireValid(value === null || typeof value === "string");
    else if (Array.isArray(initial)) requireValid(Array.isArray(value));
    else if (typeof initial === "object") requireValid(isRecord(value));
    else requireValid(typeof initial === typeof value);
    recognized = true;
  }
  requireValid(recognized);
}

export async function syncFromGitDir(path: string): Promise<number> {
  const bundle: unknown = JSON.parse(await readTextFile(configPath(path)));
  requireValid(isRecord(bundle));
  const entries = new Map<string, string>();
  for (const key of SYNC_KEYS) {
    if (!(key in bundle)) continue;
    const raw = bundle[key];
    const value: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    requireValid(isRecord(value));
    if (key === CREDENTIAL_VAULT_STORAGE_KEY) {
      if ("mode" in value || "verifier" in value) {
        const vault = parseVault(value);
        if (vault.mode === "default") await unlockVaultDocument(vault);
      } else {
        // Older versions persisted the credentials array through Zustand.
        requireValid(isRecord(value.state) || value.version === undefined);
        const legacy = isRecord(value.state) ? value.state : value;
        requireValid(Array.isArray(legacy.credentials) && legacy.credentials.every((entry) =>
          isRecord(entry) && typeof entry.id === "string" && typeof entry.name === "string" && !("secret" in entry)));
      }
    } else {
      const state = value.state;
      requireValid(isRecord(state) && Object.keys(state).length > 0);
      const version = value.version ?? 0;
      requireValid(typeof version === "number" && Number.isInteger(version) && version >= 0);
      if (key === "lazy-term-settings") {
        requireValid(version <= (useSettingsStore.persist.getOptions().version ?? 0));
        validateSettings(state);
      } else if (key === "lazy-term-quick-commands") {
        requireValid(version <= (useQuickCommandsStore.persist.getOptions().version ?? 0));
        value.state = { commands: parseCommands(state.commands) };
      } else {
        requireValid(version === 0);
        if (key === "terminal-sessions-v10") {
          value.state = {
            nodes: parseProfiles(state.nodes),
            proxies: parseProxies(state.proxies) ?? useSshProfilesStore.getState().proxies,
          };
        }
      }
      if (key === "lazy-term-slot-config") {
        const config = state.currentConfig;
        requireValid(isRecord(config));
        for (const side of [config.left, config.right]) {
          requireValid(isRecord(side) && Array.isArray(side.modules)
            && side.modules.every((id) => typeof id === "string"));
        }
      }
    }
    entries.set(key, JSON.stringify(value));
  }
  requireValid(entries.size);
  writeConfig(entries);
  return entries.size;
}
