import { tCurrent } from "@/i18n";
import type { TerminalSession } from "@/store/tabs";

export type BackgroundProvider = "tmux" | "agent";
export interface BackgroundSession {
  provider: BackgroundProvider;
  /** A tmux name or an immutable Agent ID. */
  name: string;
  agentName?: string | null;
}

export function providerLabel(provider: BackgroundProvider) {
  return provider === "agent" ? "LazyTerm Agent" : "tmux";
}

export function backgroundLabel({ provider, name, agentName }: BackgroundSession) {
  if (agentName) name = agentName + " · " + name;
  return tCurrent("后台会话：{name}（{provider}）", { name, provider: providerLabel(provider) });
}

export function getBackgroundSession(session: TerminalSession) {
  if (session.type !== "ssh") return;
  const agent = session.connector?.getActiveAgentId?.();
  const id = agent ?? session.sshAgent?.id;
  if (id) return { provider: "agent", name: id === "new" ? "" : id, agentName: session.connector?.getActiveAgentName?.() ?? session.sshAgent?.name, active: !!agent } as const;
  if (session.sshTmuxPersistenceActive || session.sshTmuxPersistenceEnabled) {
    return {
      provider: "tmux",
      name: session.sshTmuxSessionName ?? "",
      active: !!session.sshTmuxPersistenceActive,
    } as const;
  }
}

export function backgroundTooltipLines(sessions: TerminalSession[]) {
  return sessions.flatMap((session) => {
    const info = getBackgroundSession(session);
    if (!info) return [];
    const state = info.active
      ? tCurrent("后台会话已连接")
      : session.connectionStatus.disconnectCause === "agent-detached"
        ? tCurrent("后台会话已分离")
        : tCurrent("后台会话尚未连接");
    return [info.name ? backgroundLabel(info) + " · " + state : state];
  });
}
