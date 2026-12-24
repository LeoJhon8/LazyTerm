import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { appStorage } from "@/services/appStorage";
import { logger } from "@/lib/logger";
import type { SSHConfig, SshTmuxCapability } from "@/types/terminal";

export function getSshTmuxTargetKey({ host, port, username }: Pick<SSHConfig, "host" | "port" | "username">, route: string | null): string {
  // Preserve legacy direct keys, but never match stale proxy-ID-only caches.
  return JSON.stringify([host.trim().toLowerCase(), port, username, ...(route === "" ? [] : [{ route }])]);
}

interface SshTmuxSessionsState {
  lastRename?: { target: string; previous: string; name: string };
  sessionsByTarget: Record<string, string[] | undefined>;
  manuallySortedTargets: Record<string, true | undefined>;
  setSessions: (target: string, names: string[]) => void;
  moveSession: (target: string, name: string, overName: string, position: "before" | "after") => void;
}

// A cached name alone cannot distinguish a same-name replacement.
const creationTimes = new Map<string, Map<string, number>>();

export function cachedTmuxCreatedAt(target: string, name: string) {
  return creationTimes.get(target)?.get(name);
}

let revision = 0;
const lastUpdateByTarget = new Map<string, number>();

export async function cacheSshTmuxSessions(
  target: string,
  load: () => Promise<SshTmuxCapability>,
): Promise<SshTmuxCapability> {
  const requestRevision = ++revision;
  const capability = await load();
  if (requestRevision > (lastUpdateByTarget.get(target) ?? 0)) {
    lastUpdateByTarget.set(target, requestRevision);
    creationTimes.set(target, new Map(capability.sessions.map((item) => [item.name, item.createdAt])));
    updateCache(() => useSshTmuxSessionsStore.getState().setSessions(target, capability.sessions.map(({ name }) => name)));
  }
  return capability;
}

export function renameCachedTmuxSession(target: string, previous: string, name: string, createdAt: number) {
  lastUpdateByTarget.set(target, ++revision);
  const times = creationTimes.get(target) ?? new Map<string, number>();
  times.delete(previous);
  times.set(name, createdAt);
  creationTimes.set(target, times);
  updateCache(() => {
    const { sessionsByTarget } = useSshTmuxSessionsStore.getState();
    const current = sessionsByTarget[target] ?? [];
    if (!current.includes(previous)) return;
    const names = current.filter((item) => item !== name).map((item) => item === previous ? name : item);
    useSshTmuxSessionsStore.setState({
      sessionsByTarget: { ...sessionsByTarget, [target]: names },
      lastRename: { target, previous, name },
    });
  });
}

export function removeCachedSshTmuxSession(target: string, name: string): void {
  updateCachedSshTmuxSessions(target, (names) => names.filter((candidate) => candidate !== name));
}

export function updateCachedSshTmuxSessions(target: string, update: (names: string[]) => string[]): void {
  lastUpdateByTarget.set(target, ++revision);
  updateCache(() => {
    const { sessionsByTarget, setSessions } = useSshTmuxSessionsStore.getState();
    const names = update(sessionsByTarget[target] ?? []);
    const times = creationTimes.get(target);
    if (times) for (const name of times.keys()) if (!names.includes(name)) times.delete(name);
    setSessions(target, names);
  });
}

export function moveCachedSshTmuxSession(target: string, name: string, overName: string, position: "before" | "after"): void {
  updateCache(() => useSshTmuxSessionsStore.getState().moveSession(target, name, overName, position));
}

function updateCache(update: () => void): void {
  try {
    update();
  } catch (error) {
    logger.warn("FE/ssh/tmux-cache", "无法保存 tmux 会话列表", { error });
  }
}

export const useSshTmuxSessionsStore = create<SshTmuxSessionsState>()(
  persist(
    (set) => ({
      sessionsByTarget: {},
      manuallySortedTargets: {},
      setSessions: (target, names) => set(({ sessionsByTarget, manuallySortedTargets }) => {
        if (names.length > 0) {
          if (!manuallySortedTargets[target]) {
            return { lastRename: undefined, sessionsByTarget: { ...sessionsByTarget, [target]: names } };
          }
          const unplacedNames = new Set(names);
          const existingOrder = (sessionsByTarget[target] ?? []).filter((name) => unplacedNames.delete(name));
          return { lastRename: undefined, sessionsByTarget: { ...sessionsByTarget, [target]: [...existingOrder, ...unplacedNames] } };
        }

        const nextSessions = { ...sessionsByTarget };
        const nextSortedTargets = { ...manuallySortedTargets };
        delete nextSessions[target];
        delete nextSortedTargets[target];
        return { lastRename: undefined, sessionsByTarget: nextSessions, manuallySortedTargets: nextSortedTargets };
      }),
      moveSession: (target, name, overName, position) => set((state) => {
        const names = state.sessionsByTarget[target];
        if (!names || name === overName) return state;
        const from = names.indexOf(name);
        const over = names.indexOf(overName);
        if (from < 0 || over < 0) return state;

        const insertionIndex = over + (position === "after" ? 1 : 0) - (from < over ? 1 : 0);
        if (insertionIndex === from) return state;
        const reordered = [...names];
        reordered.splice(from, 1);
        reordered.splice(insertionIndex, 0, name);
        return {
          sessionsByTarget: { ...state.sessionsByTarget, [target]: reordered },
          manuallySortedTargets: { ...state.manuallySortedTargets, [target]: true },
        };
      }),
    }),
    {
      name: "lazy-term-ssh-tmux-sessions",
      storage: createJSONStorage(() => appStorage),
      partialize: ({ sessionsByTarget, manuallySortedTargets }) => ({ sessionsByTarget, manuallySortedTargets }),
    },
  ),
);
