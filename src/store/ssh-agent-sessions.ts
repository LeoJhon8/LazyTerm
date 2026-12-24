import type { SshAgentListing, SshAgentSessionInfo } from "@/types/terminal";
import { create } from "zustand";
import { getErrorMessage } from "@/lib/errorUtils";
import { logger } from "@/lib/logger";
import { isValidTmuxSessionName } from "@/lib/ssh-tmux";
import { appStorage } from "@/services/appStorage";
import { persist, createJSONStorage } from "zustand/middleware";

interface AgentList {
  items: SshAgentSessionInfo[];
  revision: number;
}

type AgentLists = Record<string, AgentList | undefined>;
export const useAgentLists = create<AgentLists>()(persist(() => ({} as AgentLists), {
  name: "lazy-term-ssh-agent-sessions",
  storage: createJSONStorage(() => appStorage),
  merge: (stored, current) => {
    if (!stored || typeof stored !== "object") return current;
    const restored: AgentLists = { ...current };
    for (const [key, list] of Object.entries(stored as AgentLists)) {
      if (!key.startsWith("[") || !Array.isArray(list?.items)) continue;
      const items = list.items.filter((item) => typeof item?.id === "string" && /^[0-9a-f]{16}$/.test(item.id)
        && (item.name == null || (typeof item.name === "string" && isValidTmuxSessionName(item.name))));
      restored[key] = { revision: 0, items: items.map(({ id, name }) => ({ id, name })) };
    }
    return restored;
  },
  // Revisions and occupancy are only meaningful for the current app run.
  partialize: (state) => Object.fromEntries(Object.entries(state).flatMap(([key, list]) =>
    list?.items.length ? [[key, { revision: 0, items: list.items.map(({ id, name }) => ({ id, name })) }]] : [])),
}));
let revision = 0;

function saveAgentList(change: AgentLists) {
  try {
    useAgentLists.setState(change);
  } catch (error) {
    // A full local cache must not turn a successful remote operation into a failure.
    logger.warn("FE/ssh/agent-cache", "无法保存 Agent 后台会话列表", { error });
  }
}

export function updateAgentList(target: string, update: (items: SshAgentSessionInfo[]) => SshAgentSessionInfo[]) {
  const current = useAgentLists.getState()[target];
  saveAgentList({ [target]: { items: update(current?.items ?? []), revision: ++revision } });
}

export async function cacheAgentList(target: string, load: () => Promise<SshAgentListing>) {
  const request = ++revision;
  const listing = await load().catch((error: unknown) => {
    if (getErrorMessage(error) === "SSH_AGENT_NOT_INSTALLED"
      && request > (useAgentLists.getState()[target]?.revision ?? 0)) {
      saveAgentList({ [target]: { items: [], revision: request } });
    }
    throw error;
  });
  const current = useAgentLists.getState()[target];
  if (request > (current?.revision ?? 0)) {
    const remaining = new Map(listing.sessions.map((item) => [item.id, item]));
    const ordered: SshAgentSessionInfo[] = [];
    for (const previous of current?.items ?? []) {
      const item = remaining.get(previous.id);
      if (item) ordered.push(item);
      remaining.delete(previous.id);
    }
    saveAgentList({ [target]: { items: [...ordered, ...remaining.values()], revision: request } });
  }
  return listing;
}

export function moveAgentSession(target: string, id: string, over: string, position: "before" | "after") {
  updateAgentList(target, (items) => {
    const source = items.find((item) => item.id === id);
    const ordered = items.filter((item) => item.id !== id);
    const index = ordered.findIndex((item) => item.id === over);
    if (!source || index < 0) return items;
    ordered.splice(index + Number(position === "after"), 0, source);
    return ordered;
  });
}
