import { tCurrent } from "@/i18n";
import { getErrorMessage } from "@/lib/errorUtils";
import { isValidTmuxSessionName } from "@/lib/ssh-tmux";
import { classifyConnectionFailure, sshProxyFailure } from "@/services/connection/connectionErrors";
import { getSshRouteKey, needsSshLogin, prepareSshConnectConfig, prepareSshProxy } from "@/services/connection/sshLogin";
import { invokeTauriSerialized } from "@/services/tauri";
import { resolveSshCredential } from "@/store/credentials";
import { requestSshPassword } from "@/store/ssh-password-prompt";
import { cacheSshTmuxSessions, getSshTmuxTargetKey, updateCachedSshTmuxSessions } from "@/store/ssh-tmux-sessions";
import { useTabsStore } from "@/store/tabs";
import type { SSHConfig, SshTmuxCapability } from "@/types/terminal";

export type SshTmuxSessionAction = { type: "list" } | { type: "create" | "delete"; name: string };

export interface SshTmuxErrorPresentation {
  summary: string;
  technicalDetails?: string;
}

class TmuxActionError extends Error {}

const TMUX_ACTION_FAILURE_KEYS = {
  list: "获取 tmux 列表失败",
  create: "新建 tmux 会话失败",
  delete: "结束远端会话失败",
} as const;

export function getSshTmuxErrorPresentation(
  action: SshTmuxSessionAction["type"],
  error: unknown,
): SshTmuxErrorPresentation {
  if (error instanceof TmuxActionError) {
    return {
      summary: error.message,
      technicalDetails: error.cause === undefined ? undefined : getErrorMessage(error.cause),
    };
  }

  const { code, technicalDetails } = classifyConnectionFailure("ssh", error);
  const operation = tCurrent(TMUX_ACTION_FAILURE_KEYS[action]);
  const disconnected = code === "REMOTE_CLOSED"
    || /^(?:(?:连接失败|connection failed)\s*[:：]\s*)?disconnected[.!]?$/i.test(technicalDetails.trim());

  let reason: string | undefined;
  const proxy = sshProxyFailure(technicalDetails);
  if (proxy) {
    reason = proxy.summary;
  } else if (disconnected) {
    reason = tCurrent("SSH 连接已断开");
  } else if (code === "CONNECT_TIMEOUT" || code === "IO_TIMEOUT" || technicalDetails.startsWith("SSH 连接准备超时")) {
    reason = tCurrent("SSH 操作超时");
  } else if (code === "AUTH_REJECTED") {
    reason = tCurrent("SSH 认证未通过。");
  } else if (code === "HOST_KEY_CHANGED") {
    reason = tCurrent("SSH 主机身份校验失败。");
  } else if (technicalDetails === "SSH_TMUX_UNAVAILABLE") {
    reason = tCurrent("远端未安装 tmux。");
  }

  return {
    summary: reason ? tCurrent("{operation} · {reason}", { operation, reason }) : operation,
    technicalDetails,
  };
}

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
  expectedTarget?: string,
): Promise<{ capability?: SshTmuxCapability } | null> {
  const config = resolveSshCredential(profile);
  const configuredRoute = getSshRouteKey(config.proxyId);
  const target = getSshTmuxTargetKey(config, configuredRoute);
  if (expectedTarget !== undefined && expectedTarget !== target) throw new Error("SSH_PROXY_ROUTE_CHANGED");

  if (action.type === "list" && configuredRoute !== null) {
    const connector = useTabsStore.getState().sessions.map((session) => session.connector).find((candidate) =>
      candidate?.isConnected && candidate.getTmuxTargetKey?.() === target && candidate.checkTmuxCapability,
    );
    if (connector?.checkTmuxCapability) return { capability: await connector.checkTmuxCapability() };
  } else if (action.type !== "list" && !isValidTmuxSessionName(action.name)) {
    throw new TmuxActionError(tCurrent("tmux 会话名称无效。"));
  }

  if (action.type === "delete" && configuredRoute !== null) {
    const localSession = findOpenSshTmuxSession(target, action.name);
    if (localSession) {
      const connector = localSession.connector;
      if (!connector?.isConnected || !connector.isTmuxPersistenceActive?.() || !connector.killTmuxSession) {
        throw new TmuxActionError(tCurrent("此 tmux 会话正在连接，请稍后重试。"));
      }
      await connector.killTmuxSession();
      return {};
    }
  }

  const route = await prepareSshProxy(config, signal);
  if (signal.aborted || !route) return null;
  const login = needsSshLogin(config) ? await requestSshPassword(config, signal) : undefined;
  if (signal.aborted || login === null) return null;
  const connectConfig = await prepareSshConnectConfig(config, login);
  if (signal.aborted) return null;
  if (configuredRoute !== (route.proxy_route ?? "") || configuredRoute !== getSshRouteKey(config.proxyId)) {
    throw new Error("SSH_PROXY_ROUTE_CHANGED");
  }
  if (connectConfig.username !== config.username) {
    throw new TmuxActionError(tCurrent("请使用此 SSH 配置的用户名管理 tmux 会话。"));
  }

  const run = () => invokeTauriSerialized<SshTmuxCapability | null>(`ssh-tmux:${target}:manage`, "manage_ssh_tmux_sessions", {
    config: { ...connectConfig, ...route },
    action,
  }, { scope: "FE/ssh/tmux-manage" });

  if (action.type === "list") {
    const capability = await cacheSshTmuxSessions(target, async () => {
      const result = await run();
      if (!result) throw new TmuxActionError(tCurrent("无法读取此 tmux 会话。"));
      return result;
    });
    return { capability };
  }

  if (action.type === "delete" && findOpenSshTmuxSession(target, action.name)) {
    throw new TmuxActionError(tCurrent("此 tmux 会话正在连接，请稍后重试。"));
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
    if (reason === "SSH_TMUX_UNAVAILABLE") throw new TmuxActionError(tCurrent("远端未安装 tmux。"), { cause: error });
    if (reason === "SSH_TMUX_SESSION_IN_USE") throw new TmuxActionError(tCurrent("此 tmux 会话正在连接，请稍后重试。"), { cause: error });
    if (reason === "SSH_TMUX_CREATE_FAILED") throw new TmuxActionError(tCurrent("远端未能创建 tmux 会话。"), { cause: error });
    throw error;
  }
}
