import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { appStorage } from "@/services/appStorage";
import { useTabsStore, type TerminalSession } from "@/store/tabs";
import type { SessionConnector, SSHConfig, SshTmuxSessionInfo } from "@/types/terminal";

export interface TmuxSessionTagTarget {
  key: string;
  name: string;
  provider?: "agent" | "tmux";
  agentName?: string | null;
}

export function getTmuxSessionTagsKey(
  ssh: Pick<SSHConfig, "host" | "port" | "username" | "proxyId">,
  session: Pick<SshTmuxSessionInfo, "name" | "createdAt">,
  route: string | null | undefined,
): string {
  return JSON.stringify([ssh.host.trim().toLowerCase(), ssh.port, ssh.username, session.name, session.createdAt, ...(ssh.proxyId ? [{ route }] : [])]);
}

export function getAgentTagTarget(target: string, id: string, agentName?: string | null): TmuxSessionTagTarget {
  return { key: JSON.stringify(["agent", target, id]), name: id, provider: "agent", agentName };
}

export function isConnectedBackgroundSession(session: TerminalSession): boolean {
  return session.type === "ssh"
    && (session.sshTmuxPersistenceActive === true || !!session.connector?.getActiveAgentId?.())
    && session.connectionStatus.phase === "connected";
}

export function getConnectedBackgroundTagTarget(session: TerminalSession): TmuxSessionTagTarget | null {
  if (!isConnectedBackgroundSession(session)) return null;
  const id = session.connector?.getActiveAgentId?.();
  if (id) {
    const target = session.connector?.getTmuxTargetKey?.();
    return target ? getAgentTagTarget(target, id, session.connector?.getActiveAgentName?.()) : null;
  }
  const { sshTmuxSessionName: name, sshTmuxSessionCreatedAt: createdAt } = session;
  const sshConfig = session.config?.sshConfig;
  if (!sshConfig || !name || createdAt === undefined) return null;

  return { name, key: getTmuxSessionTagsKey(sshConfig, { name, createdAt }, session.connector?.getSshRouteKey?.()) };
}

const pendingLookups = new WeakMap<SessionConnector, Promise<void>>();

export async function loadConnectedBackgroundTagTarget(sessionId: string): Promise<void> {
  const findSession = () => useTabsStore.getState().sessions.find((session) => session.id === sessionId);
  const session = findSession();
  if (!session?.sshTmuxPersistenceActive || !isConnectedBackgroundSession(session) || session.sshTmuxSessionCreatedAt !== undefined) return;

  const { connector, sshTmuxSessionName: name } = session;
  if (!name || !session.config?.sshConfig || !connector?.isConnected || !connector.checkTmuxCapability) return;

  const pending = pendingLookups.get(connector);
  if (pending) return pending;

  const lookup = connector.checkTmuxCapability().then(({ sessions }) => {
    const tmux = sessions.find((candidate) => candidate.name === name);
    const latest = findSession();
    if (!tmux || !latest || latest.connector !== connector || latest.sshTmuxSessionName !== name || !isConnectedBackgroundSession(latest)) {
      return;
    }

    useTabsStore.getState().updateSession(sessionId, { sshTmuxSessionCreatedAt: tmux.createdAt });
  }).catch(() => {
    // 查询失败时保留原提示，下一次悬停或打开编辑器时可重试。
  }).finally(() => pendingLookups.delete(connector));
  pendingLookups.set(connector, lookup);
  return lookup;
}

export function renameTmuxTags(ssh: SSHConfig, route: string, previous: string, name: string, createdAt: number) {
  const from = getTmuxSessionTagsKey(ssh, { name: previous, createdAt }, route);
  const to = getTmuxSessionTagsKey(ssh, { name, createdAt }, route);
  const tags = useTmuxSessionTagsStore.getState().tagsBySession;
  if (!tags[from] && !tags[to]) return;
  const next = { ...tags };
  delete next[from];
  delete next[to];
  if (tags[from]) next[to] = tags[from];
  useTmuxSessionTagsStore.setState({ tagsBySession: next });
}

interface TmuxSessionTagsState {
  tagsBySession: Record<string, string[]>;
  setTags: (key: string, tags: string[]) => void;
}

export const useTmuxSessionTagsStore = create<TmuxSessionTagsState>()(
  persist(
    (set) => ({
      tagsBySession: {},
      setTags: (key, tags) => set((state) => {
        const tagsBySession = { ...state.tagsBySession };
        if (tags.length > 0) {
          tagsBySession[key] = tags;
        } else {
          delete tagsBySession[key];
        }
        return { tagsBySession };
      }),
    }),
    {
      name: "lazy-term-tmux-session-tags",
      storage: createJSONStorage(() => appStorage),
      partialize: ({ tagsBySession }) => ({ tagsBySession }),
    },
  ),
);
