import { create } from "zustand";
import { isProxyId } from "@/lib/ssh-proxy";
import { appStorage } from "@/services/appStorage";

export type ProxyUse = "default" | "updates" | "ai";
type ProxyChoice = "system" | "inherit" | "direct" | `proxy:${string}`;
type Preferences = Record<ProxyUse, ProxyChoice>;
const key = "lazy-term-app-proxy";
const invalid = "proxy:";

function readChoice(value: unknown, scope: ProxyUse): ProxyChoice {
  if (value === "direct") return value;
  if (scope === "default" && value === "system") return value;
  if (scope !== "default" && value === "inherit") return value;
  if (typeof value === "string" && value.startsWith("proxy:") && isProxyId(value.slice(6))) {
    return value as ProxyChoice;
  }
  return invalid;
}

function loadPreferences(): Preferences {
  try {
    const raw = appStorage.getItem(key);
    if (raw === null) return { default: "system", updates: "inherit", ai: "inherit" };
    const stored = JSON.parse(raw);
    if (stored?.version === 0 && stored.state && typeof stored.state === "object") {
      return {
        default: readChoice(stored.state.default, "default"),
        updates: readChoice(stored.state.updates, "updates"),
        ai: readChoice(stored.state.ai, "ai"),
      };
    }
  } catch {
    // Only an absent record can safely use first-run defaults.
  }
  return { default: invalid, updates: invalid, ai: invalid };
}

export const useAppProxyStore = create<Preferences>()(loadPreferences);

export function saveProxyChoice(scope: ProxyUse, value: string): boolean {
  const choice = readChoice(value, scope);
  if (choice === invalid) return false;
  const state = { ...useAppProxyStore.getState(), [scope]: choice };
  try {
    appStorage.setItem(key, JSON.stringify({ state, version: 0 }));
  } catch {
    return false;
  }
  useAppProxyStore.setState(state);
  return true;
}
