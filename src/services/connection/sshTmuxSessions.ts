import { tCurrent } from "@/i18n";
import { getErrorMessage } from "@/lib/errorUtils";
import { isValidTmuxSessionName } from "@/lib/ssh-tmux";
import { needsSshLogin, prepareSshConnectConfig } from "@/services/connection/sshLogin";
import { invokeTauriSerialized } from "@/services/tauri";
import { resolveSshCredential } from "@/store/credentials";
import { requestSshPassword } from "@/store/ssh-password-prompt";
import { cacheSshTmuxSessions, getSshTmuxTargetKey, updateCachedSshTmuxSessions } from "@/store/ssh-tmux-sessions";
import { useTabsStore } from "@/store/tabs";
import type { SSHConfig, SshTmuxCapability } from "@/types/terminal";

export type SshTmuxSessionAction = { type: "list" } | { type: "create" | "delete"; name: string };

export function findOpenSshTmuxSession(target: string, name: string) {
  return useTabsStore.getState().sessions.find((session) =>
    session.type === "ssh"
    && session.connector?.getTmuxTargetKey?.() === target
    && session.sshTmuxSessionName === name
    && (session.sshTmuxPersistenceActive || session.sshTmuxPersistenceEnabled)
    && (session.connectionStatus.retryPending || !["closing", "failed", "disconnected"].includes(session.connectionStatus.phase)),
  );
}

export async function manageSshTmuxSessions(
  profile: SSHConfig,
  action: SshTmuxSessionAction,
  signal: AbortSignal,
): Promise<{ capability?: SshTmuxCapability } | null> {
  const config = resolveSshCredential(profile);
  const target = getSshTmuxTargetKey(config);

  if (action.type === "list") {
    const connector = useTabsStore.getState().sessions.map((session) => session.connector).find((candidate) =>
      candidate?.isConnected && candidate.getTmuxTargetKey?.() === target && candidate.checkTmuxCapability,
    );
    if (connector?.checkTmuxCapability) return { capability: await connector.checkTmuxCapability() };
  } else if (!isValidTmuxSessionName(action.name)) {
    throw new Error(tCurrent("tmux 会话名称无效。"));
  }

  if (action.type === "delete") {
    const localSession = findOpenSshTmuxSession(target, action.name);
    if (localSession) {
      const connector = localSession.connector;
      if (!connector?.isConnected || !connector.isTmuxPersistenceActive?.() || !connector.killTmuxSession) {
        throw new Error(tCurrent("此 tmux 会话正在连接，请稍后重试。"));
      }
      await connector.killTmuxSession();
      return {};
    }
  }

  const login = needsSshLogin(config) ? await requestSshPassword(config, signal) : undefined;
  if (signal.aborted || login === null) return null;
  const connectConfig = await prepareSshConnectConfig(config, login);
  if (signal.aborted) return null;
  if (connectConfig.username !== config.username) {
    throw new Error(tCurrent("请使用此 SSH 配置的用户名管理 tmux 会话。"));
  }

  const run = () => invokeTauriSerialized<SshTmuxCapability | null>(`ssh-tmux:${target}:manage`, "manage_ssh_tmux_sessions", {
    config: connectConfig,
    action,
  }, { scope: "FE/ssh/tmux-manage" });

  if (action.type === "list") {
    const capability = await cacheSshTmuxSessions(target, async () => {
      const result = await run();
      if (!result) throw new Error(tCurrent("无法读取此 tmux 会话。"));
      return result;
    });
    return { capability };
  }

  if (action.type === "delete" && findOpenSshTmuxSession(target, action.name)) {
    throw new Error(tCurrent("此 tmux 会话正在连接，请稍后重试。"));
  }

  try {
    const capability = await run();
    updateCachedSshTmuxSessions(target, (names) => {
      if (capability) return capability.sessions.map(({ name }) => name);
      const remaining = names.filter((name) => name !== action.name);
      return action.type === "create" ? [action.name, ...remaining] : remaining;
    });
    return { capability: capability ?? undefined };
  } catch (error) {
    const reason = getErrorMessage(error);
    if (reason === "SSH_TMUX_UNAVAILABLE") throw new Error(tCurrent("远端未安装 tmux。"));
    if (reason === "SSH_TMUX_SESSION_IN_USE") throw new Error(tCurrent("此 tmux 会话正在连接，请稍后重试。"));
    if (reason === "SSH_TMUX_CREATE_FAILED") throw new Error(tCurrent("远端未能创建 tmux 会话。"));
    throw error;
  }
}
