import { logger } from "@/lib/logger";
import { renameTmuxTags } from "@/store/tmux-session-tags";
import { tCurrent } from "@/i18n";
import { getBackgroundSession, type BackgroundProvider } from "@/lib/ssh-background";
import { IS_SSH_BACKGROUND_MODE_SUPPORTED } from "@/lib/platform";
import { cacheAgentList, updateAgentList } from "@/store/ssh-agent-sessions";
import { getErrorMessage } from "@/lib/errorUtils";
import { isValidTmuxSessionName } from "@/lib/ssh-tmux";
import { classifyConnectionFailure, sshProxyFailure } from "@/services/connection/connectionErrors";
import { getSshRouteKey, needsSshLogin, prepareSshConnectConfig, prepareSshProxy } from "@/services/connection/sshLogin";
import { invokeTauriSerialized } from "@/services/tauri";
import { resolveSshCredential } from "@/store/credentials";
import { requestSshPassword } from "@/store/ssh-password-prompt";
import {
  cachedTmuxCreatedAt, cacheSshTmuxSessions, getSshTmuxTargetKey, renameCachedTmuxSession, updateCachedSshTmuxSessions,
} from "@/store/ssh-tmux-sessions";
import { clearDetachedAgentBindings, useTabsStore } from "@/store/tabs";
import type { SshAgentListing, SshAgentSessionInfo, SSHConfig, SshTmuxCapability } from "@/types/terminal";

export interface BackgroundRename {
  type: "rename";
  provider: BackgroundProvider;
  name: string;
  newName: string;
  agentName?: string | null;
  createdAt?: number;
}

export type SshTmuxSessionAction = { type: "list" } | BackgroundRename | { type: "create" | "delete"; name: string; provider?: BackgroundProvider; agentName?: string | null };

export interface SshTmuxErrorPresentation {
  summary: string;
  technicalDetails?: string;
}

class TmuxActionError extends Error {}

const TMUX_ACTION_FAILURE_KEYS = {
  list: "获取后台会话列表失败",
  create: "新建后台会话失败",
  delete: "结束远端后台会话失败",
  rename: "重命名后台会话失败",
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
  const managementErrors: Record<string, string> = {
    SSH_BACKGROUND_NAME_TAKEN: tCurrent("同名后台会话已存在，请更换名称。"),
    SSH_BACKGROUND_STALE: tCurrent("后台会话已变化，请刷新列表后重试。"),
    SSH_TMUX_SESSION_IN_USE: tCurrent("此后台会话正在连接，请稍后重试。"),
    SSH_BACKGROUND_RENAME_UNKNOWN: tCurrent("无法确认操作结果，请先刷新后台会话列表。"),
    SSH_AGENT_NOT_INSTALLED: tCurrent("请先在 SSH 标签的后台模式中安装 LazyTerm Agent。"),
    SSH_AGENT_NAME_TAKEN: action === "rename" ? tCurrent("同名后台会话已存在，请更换名称。") : tCurrent("同名后台会话已存在，请恢复已有会话或更换名称。"),
    SSH_AGENT_RENAME_UNSUPPORTED: tCurrent("此会话由旧版 Agent 创建，无法重命名。更新后新建的会话支持重命名。"),
    SSH_AGENT_ID_NOT_LISTED: tCurrent("远端列表中未找到此会话 ID，请刷新后台会话列表。"),
    SSH_AGENT_NO_CONTROL_INFO: action === "delete"
      ? tCurrent("会话仍在列表中，但无法远程结束。请回到或按原 ID 恢复该会话，保存工作并退出前台程序，再在 Shell 中执行 exit。")
      : tCurrent("会话仍在列表中，但无法重命名。旧版 Agent 创建的会话不支持此操作。"),
    SSH_AGENT_CONTROL_UNAVAILABLE: tCurrent("无法连接 Agent 管理通道，请刷新后台会话列表后重试。"),
    SSH_AGENT_UPDATE_REQUIRED: tCurrent("当前 Agent 不支持此操作，请在后台模式中更新后重试。"),
    SSH_AGENT_RESULT_UNKNOWN: tCurrent("无法确认操作结果，请先刷新后台会话列表。"),
  };
  if (Object.hasOwn(managementErrors, technicalDetails)) {
    return { summary: managementErrors[technicalDetails], technicalDetails };
  }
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

export function findOpenBackgroundSession(target: string, name: string, provider: BackgroundProvider) {
  return useTabsStore.getState().sessions.find((session) => {
    if (session.connector?.getTmuxTargetKey?.() !== target) return false;
    const item = getBackgroundSession(session);
    return item?.provider === provider && item.name === name
      && (session.connectionStatus.retryPending || !["closing", "failed", "disconnected"].includes(session.connectionStatus.phase));
  });
}

type ProbeResult<T> = { Ok: T } | { Err: string };
interface BackgroundLists {
  tmux: ProbeResult<SshTmuxCapability>;
  agent: ProbeResult<SshAgentListing>;
}

function unwrap<T>(result: ProbeResult<T>): T {
  if ("Err" in result) throw new Error(result.Err);
  return result.Ok;
}

interface ManagementResult {
  createdId?: string;
  capability?: SshTmuxCapability;
  agentSessions?: SshAgentSessionInfo[];
  failedProvider?: BackgroundProvider;
}

async function collectLists(tmux: Promise<SshTmuxCapability>, agent: Promise<SshAgentListing>): Promise<ManagementResult> {
  const [first, second] = await Promise.allSettled([tmux, agent]);
  const capability = first.status === "fulfilled" ? first.value : undefined;
  const agentSessions = second.status === "fulfilled" ? second.value.sessions : undefined;
  const agentMissing = second.status === "rejected" && getErrorMessage(second.reason) === "SSH_AGENT_NOT_INSTALLED";
  if (first.status === "rejected" && !agentSessions) throw first.reason;
  if (second.status === "rejected" && !agentMissing && !capability?.available) throw second.reason;
  return {
    capability,
    agentSessions,
    failedProvider: !capability ? "tmux" : !agentSessions && !agentMissing ? "agent" : undefined,
  };
}

export async function renameBackgroundSession(
  ssh: SSHConfig, target: string, route: string, action: BackgroundRename,
  connection: Record<string, unknown>,
): Promise<ManagementResult> {
  const { provider, name, newName } = action;
  if (getSshRouteKey(ssh.proxyId) !== route || getSshTmuxTargetKey(ssh, route) !== target) {
    throw new Error("SSH_PROXY_ROUTE_CHANGED");
  }
  if (!isValidTmuxSessionName(newName) || !isValidTmuxSessionName(name)) {
    throw new TmuxActionError(tCurrent("后台会话名称无效。"));
  }

  let createdAt: number | undefined;
  if (provider === "agent") {
    if (!IS_SSH_BACKGROUND_MODE_SUPPORTED) throw new Error("SSH_AGENT_INVALID_REQUEST");
    const id = await invokeTauriSerialized<string>(`ssh-agent:${target}:manage`, "manage_ssh_agent_session", {
      ...connection, action: { type: "rename", id: name, name: newName },
    });
    if (id !== name) throw new Error("SSH_AGENT_RESULT_UNKNOWN");
    updateAgentList(target, (items) => items.map((item) => item.id === name ? { ...item, name: newName } : item));
  } else {
    const current = findOpenBackgroundSession(target, name, provider);
    if (current && !current.connector?.isTmuxPersistenceActive?.()) throw new Error("SSH_TMUX_SESSION_IN_USE");
    if (current?.sshTmuxSessionCreatedAt !== undefined && action.createdAt !== undefined
      && action.createdAt !== current.sshTmuxSessionCreatedAt) throw new Error("SSH_BACKGROUND_STALE");
    createdAt = await invokeTauriSerialized<number>(`ssh-tmux:${target}:manage`, "rename_ssh_tmux_session", {
      ...connection, name, newName,
      createdAt: action.createdAt ?? current?.sshTmuxSessionCreatedAt ?? cachedTmuxCreatedAt(target, name),
    });
    renameCachedTmuxSession(target, name, newName, createdAt);
    try {
      renameTmuxTags(ssh, route, name, newName, createdAt);
    } catch (error) {
      logger.warn("FE/ssh/tmux-cache", "无法保存后台会话标签", { error });
    }
  }

  const tabs = useTabsStore.getState();
  for (const session of tabs.sessions) {
    if (session.connector?.getTmuxTargetKey?.() !== target) continue;
    const item = getBackgroundSession(session);
    if (item?.provider !== provider || item.name !== name) continue;
    if (provider === "tmux" && session.sshTmuxSessionCreatedAt !== undefined
      && session.sshTmuxSessionCreatedAt !== createdAt) continue;
    session.connector.applyBackgroundRename?.(provider, name, newName);
    tabs.updateSession(session.id, provider === "agent"
      ? { sshAgent: session.sshAgent && { ...session.sshAgent, name: newName } }
      : { sshTmuxSessionName: newName, sshTmuxSessionCreatedAt: createdAt });
  }
  return {};
}

export async function manageBackgroundSessions(
  profile: SSHConfig,
  action: SshTmuxSessionAction,
  signal: AbortSignal,
  expectedTarget?: string,
): Promise<ManagementResult | null> {
  const config = resolveSshCredential(profile);
  const configuredRoute = getSshRouteKey(config.proxyId);
  const target = getSshTmuxTargetKey(config, configuredRoute);
  if (expectedTarget !== undefined && expectedTarget !== target) throw new Error("SSH_PROXY_ROUTE_CHANGED");

  const provider = action.type === "list" ? undefined : action.provider ?? "tmux";
  if (action.type === "list" && configuredRoute !== null) {
    const connector = useTabsStore.getState().sessions.map((session) => session.connector).find((candidate) =>
      candidate?.isConnected && candidate.getTmuxTargetKey?.() === target && candidate.checkTmuxCapability,
    );
    if (connector?.checkTmuxCapability) {
      if (IS_SSH_BACKGROUND_MODE_SUPPORTED && connector.listAgentSessions) {
        return collectLists(connector.checkTmuxCapability(), connector.listAgentSessions());
      }
      return { capability: await connector.checkTmuxCapability() };
    }
  } else if (action.type !== "list" && !(provider === "agent" && action.type === "create" && !action.name) && !isValidTmuxSessionName(action.name)) {
    throw new TmuxActionError(tCurrent("后台会话名称无效。"));
  }

  if (action.type === "delete" && configuredRoute !== null) {
    const localSession = findOpenBackgroundSession(target, action.name, provider!);
    if (localSession) {
      const connector = localSession.connector;
      if (!connector?.isConnected || !(provider === "agent" ? connector.getActiveAgentId?.() === action.name : connector.isTmuxPersistenceActive?.()) || !connector.killBackgroundSession) {
        throw new TmuxActionError(tCurrent("此后台会话正在连接，请稍后重试。"));
      }
      await connector.killBackgroundSession();
      return {};
    }
  }

  const manageAgent = async (connection: Record<string, unknown>): Promise<ManagementResult> => {
    if (action.type === "list" || action.type === "rename" || !IS_SSH_BACKGROUND_MODE_SUPPORTED) throw new Error("SSH_AGENT_INVALID_REQUEST");
    const request = action.type === "create" ? { type: "create", name: action.name || null }
      : { type: "delete", id: action.name };
    const id = await invokeTauriSerialized<string>(`ssh-agent:${target}:manage`, "manage_ssh_agent_session", {
      ...connection, action: request,
    });
    if (action.type === "create") {
      updateAgentList(target, (items) => [{ id, name: action.name || null }, ...items.filter((item) => item.id !== id)]);
      return { createdId: id };
    }
    updateAgentList(target, (items) => items.filter((item) => item.id !== id));
    clearDetachedAgentBindings(target, id);
    return {};
  };

  if ((provider === "agent" || action.type === "rename") && configuredRoute !== null) {
    const existing = useTabsStore.getState().sessions.find((session) =>
      session.connector?.isConnected && session.connector.getTmuxTargetKey?.() === target);
    const sessionId = existing?.connector?.getBackendSessionId?.();
    if (sessionId) return action.type === "rename"
      ? renameBackgroundSession(config, target, configuredRoute, action, { sessionId })
      : manageAgent({ sessionId });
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
    throw new TmuxActionError(tCurrent("请使用此 SSH 配置的用户名管理后台会话。"));
  }

  if (action.type === "rename") {
    return renameBackgroundSession(config, target, configuredRoute, action, { config: { ...connectConfig, ...route } });
  }
  if (provider === "agent") {
    if (action.type === "delete" && findOpenBackgroundSession(target, action.name, provider)) {
      throw new TmuxActionError(tCurrent("此后台会话正在连接，请稍后重试。"));
    }
    return manageAgent({ config: { ...connectConfig, ...route } });
  }
  if (action.type === "list" && IS_SSH_BACKGROUND_MODE_SUPPORTED) {
    const lists = invokeTauriSerialized<BackgroundLists>(`ssh-tmux:${target}:manage`, "list_ssh_background_sessions", {
      config: { ...connectConfig, ...route },
    });
    const current = async () => {
      const result = await lists;
      if (signal.aborted || configuredRoute !== getSshRouteKey(config.proxyId)) throw new Error("SSH_PROXY_ROUTE_CHANGED");
      return result;
    };
    return collectLists(
      cacheSshTmuxSessions(target, async () => unwrap((await current()).tmux)),
      cacheAgentList(target, async () => unwrap((await current()).agent)),
    );
  }

  const run = () => invokeTauriSerialized<SshTmuxCapability | null>(`ssh-tmux:${target}:manage`, "manage_ssh_tmux_sessions", {
    config: { ...connectConfig, ...route },
    action,
  }, { scope: "FE/ssh/tmux-manage" });

  if (action.type === "list") {
    const capability = await cacheSshTmuxSessions(target, async () => {
      const result = await run();
      if (!result) throw new TmuxActionError(tCurrent("无法读取此后台会话。"));
      return result;
    });
    return { capability };
  }

  if (action.type === "delete" && findOpenBackgroundSession(target, action.name, provider!)) {
    throw new TmuxActionError(tCurrent("此后台会话正在连接，请稍后重试。"));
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
    if (reason === "SSH_TMUX_SESSION_IN_USE") throw new TmuxActionError(tCurrent("此后台会话正在连接，请稍后重试。"), { cause: error });
    if (reason === "SSH_TMUX_CREATE_FAILED") throw new TmuxActionError(tCurrent("远端未能创建后台会话。"), { cause: error });
    throw error;
  }
}
