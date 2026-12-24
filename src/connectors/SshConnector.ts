import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { notifyAiTerminalInput } from "@/services/aiTerminalBridge";
import type {
  ConnectionStateEvent,
  ITerminalConnector,
  AiTmuxPaneSnapshot,
  SSHConfig,
  SshAgentBinding,
  SshAgentListing,
  SshAgentInstallPlan,
  SshTmuxCapability,
} from "@/types/terminal";
import { ConnectionStateEmitter } from "./ConnectionStateEmitter";
import { getErrorMessage } from "@/lib/errorUtils";
import { logger } from "@/lib/logger";
import { invokeTauri, invokeTauriSerialized } from "@/services/tauri";
import { classifyConnectionFailure, createConnectionFailure } from "@/services/connection/connectionErrors";
import { ConnectionReadinessBarrier } from "@/services/connection/ConnectionReadinessBarrier";
import { getSshRouteKey, needsSshLogin, prepareSshConnectConfig, prepareSshProxy, type JumpLogin } from "@/services/connection/sshLogin";
import { useSettingsStore } from "@/store/settings";
import { requestSshPassword, type SshLoginChoice } from "@/store/ssh-password-prompt";
import { cacheSshTmuxSessions, getSshTmuxTargetKey, removeCachedSshTmuxSession } from "@/store/ssh-tmux-sessions";
import { tCurrent } from "@/i18n";
import { cacheAgentList, updateAgentList } from "@/store/ssh-agent-sessions";
import { IS_IOS, IS_SSH_BACKGROUND_MODE_SUPPORTED } from "@/lib/platform";

const SSH_USABLE_CHECKPOINTS = ["identity", "listeners", "backend", "remote"] as const;
const SSH_PENDING_DATA_LIMIT = 1024 * 1024;

interface SshSessionOpenResult {
  sessionId: string;
  tmuxSessionRestored: boolean;
  agentSessionId?: string | null;
}

/**
 * 估算初始 PTY 大小所需的字体配置
 */
export interface PtyFontConfig {
  fontFamily: string;
  fontSize: number;
}

/**
 * 获取默认字体配置
 */
function getDefaultFontConfig(): PtyFontConfig {
  return {
    fontFamily: "Consolas, 'Courier New', monospace",
    fontSize: 14,
  };
}

/**
 * 估算初始 PTY 大小
 * 根据容器尺寸和字体配置计算行列数
 */
function estimateInitialPtySize(fontConfig?: PtyFontConfig): { cols: number; rows: number } {
  if (typeof window === "undefined") {
    return { cols: 80, rows: 24 };
  }

  const { fontFamily, fontSize } = fontConfig ?? getDefaultFontConfig();
  const terminalContainer = document.querySelector<HTMLElement>(".terminal-container");
  const containerWidth = terminalContainer?.clientWidth ?? Math.max(window.innerWidth, 800);
  const containerHeight = terminalContainer?.clientHeight ?? Math.max(window.innerHeight, 600);

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  let cellWidth = 9;
  let cellHeight = 18;

  if (context) {
    context.font = `${fontSize}px ${fontFamily}`;
    const measured = context.measureText("W").width;
    if (Number.isFinite(measured) && measured > 0) {
      cellWidth = measured;
    }
    cellHeight = fontSize * 1.2;
  }

  const cols = Math.max(40, Math.floor(containerWidth / Math.max(cellWidth, 1)));
  const rows = Math.max(12, Math.floor(containerHeight / Math.max(cellHeight, 1)));

  return { cols, rows };
}

export interface SshConnectorOptions {
  config: SSHConfig;
  temporaryLogin?: SshLoginChoice;
  jumpLogin?: JumpLogin;
  tmuxRoute?: string;
  fontConfig?: PtyFontConfig;
  backgroundModeEnabled?: boolean;
  tmuxPersistenceEnabled?: boolean;
  logicalSessionKey?: string;
  tmuxSessionName?: string;
  tmuxAttachOnly?: boolean;
  agent?: SshAgentBinding;
}

export class SshConnector implements ITerminalConnector {
  readonly protocol = "ssh" as const;
  private config: SSHConfig;
  private temporaryLogin?: SshLoginChoice;
  private jumpLogin: JumpLogin;
  private readonly passwordPromptAbort = new AbortController();
  private fontConfig?: PtyFontConfig;
  private unlistenFn: UnlistenFn | null = null;
  private readonly requestedSessionId = crypto.randomUUID();
  private openStage: "transport" | "authentication" | "session" = "transport";
  private sessionId: string | null = null;
  private openPromise: Promise<void> | null = null;
  private closedBeforeConnect = false;
  private disconnected = false;
  private hasReceivedData = false;
  private startupCommandSessionId: string | null = null;
  private readonly readiness = new ConnectionReadinessBarrier();
  private readonly readinessCycle: number;
  private readonly stateEmitter = new ConnectionStateEmitter("FE/connector/ssh/state");
  private listenersPromise: Promise<void> | null = null;
  private dataHandler: ((data: string) => void) | null = null;
  private pendingData = "";
  private lastResize: { sessionId: string; cols: number; rows: number } | null = null;
  private backgroundModeEnabled: boolean;
  private tmuxPersistenceEnabled: boolean;
  private tmuxPersistenceActive = false;
  private endingBackgroundSession = false;
  private pendingDisconnectReason: string | null = null;
  private readonly logicalSessionKey: string;
  private tmuxSessionName: string;
  private tmuxTargetKey: string;
  private sshLoginUser?: string;
  private routeKey: string | null;
  private readonly expectedTmuxRoute?: string;
  private readonly tmuxAttachOnly: boolean;
  private agent?: SshAgentBinding;
  private activeAgentId?: string;
  private appliedBackgroundModeEnabled: boolean | null = null;
  private backgroundModeUpdatePending: Promise<void> | null = null;

  constructor(options: SshConnectorOptions) {
    this.config = options.config;
    this.temporaryLogin = options.temporaryLogin;
    this.jumpLogin = { ...options.jumpLogin };
    this.fontConfig = options.fontConfig;
    this.backgroundModeEnabled = IS_SSH_BACKGROUND_MODE_SUPPORTED && !!options.backgroundModeEnabled
      && !!(options.agent || options.tmuxPersistenceEnabled);
    this.tmuxPersistenceEnabled = !!options.tmuxPersistenceEnabled;
    this.logicalSessionKey = options.logicalSessionKey ?? this.requestedSessionId;
    this.tmuxSessionName = options.tmuxSessionName ?? this.requestedSessionId;
    this.expectedTmuxRoute = options.tmuxPersistenceEnabled ? options.tmuxRoute : undefined;
    this.routeKey = this.expectedTmuxRoute ?? getSshRouteKey(this.config.proxyId, this.jumpLogin);
    this.tmuxTargetKey = getSshTmuxTargetKey(this.config, this.routeKey);
    this.tmuxAttachOnly = options.tmuxAttachOnly === true;
    this.agent = this.backgroundModeEnabled ? options.agent : undefined;
    this.readinessCycle = this.readiness.begin(["identity"]);
  }

  get isConnected(): boolean {
    return this.sessionId === this.requestedSessionId
      && this.readiness.has(this.readinessCycle, SSH_USABLE_CHECKPOINTS);
  }

  getBackendSessionId(): string | null {
    return this.sessionId;
  }

  async open(): Promise<void> {
    if (this.isConnected) {
      return;
    }
    if (!this.openPromise) {
      this.openPromise = this.openSession().finally(() => {
        this.openPromise = null;
      });
    }
    await this.openPromise;
  }

  private async openSession(): Promise<void> {
    this.openStage = "transport";
    this.stateEmitter.emit({ phase: "connecting", stage: "preparing" });
    this.closedBeforeConnect = false;
    this.disconnected = false;
    this.hasReceivedData = false;
    try {
      await this.ensureEventListeners();
      this.readiness.mark(this.readinessCycle, "listeners");
      await this.readiness.waitFor(this.readinessCycle, ["identity", "listeners"]);
      if (this.closedBeforeConnect) {
        throw new Error("SSH connection was closed before initialization completed");
      }

      if (this.config.proxyId) this.stateEmitter.emit({ phase: "connecting", stage: "credentials" });
      const configuredRoute = getSshRouteKey(this.config.proxyId);
      const route = await prepareSshProxy(this.config, this.passwordPromptAbort.signal, this.jumpLogin);
      if (this.closedBeforeConnect || this.disconnected) return;
      if (!route) {
        this.cancelLogin();
        return;
      }
      if (this.config.proxyId) this.stateEmitter.emit({ phase: "connecting", stage: "preparing" });
      const actualRoute = route.proxy_route ?? "";
      if (this.expectedTmuxRoute !== undefined && this.expectedTmuxRoute !== actualRoute) {
        throw new Error("SSH_PROXY_ROUTE_CHANGED");
      }
      if (this.routeKey !== actualRoute) this.temporaryLogin = undefined;
      this.routeKey = actualRoute;
      const needsLogin = needsSshLogin(this.config);
      if (needsLogin && !this.temporaryLogin) {
        this.stateEmitter.emit({ phase: "connecting", stage: "credentials" });
        const answer = await requestSshPassword(this.config, this.passwordPromptAbort.signal);
        if (this.closedBeforeConnect || this.disconnected) return;
        if (answer === null) {
          this.cancelLogin();
          return;
        }
        this.temporaryLogin = answer;
        this.stateEmitter.emit({ phase: "connecting", stage: "preparing" });
      }
      const loginConfig = await prepareSshConnectConfig(this.config, needsLogin ? this.temporaryLogin : undefined);
      if (this.closedBeforeConnect || this.disconnected) return;

      if (configuredRoute !== getSshRouteKey(this.config.proxyId)) {
        throw new Error("SSH_PROXY_ROUTE_CHANGED");
      }
      const initialSize = estimateInitialPtySize(this.fontConfig);
      const shouldSendKeepAlive = this.config.port !== 2222;
      const keepAlive = this.config.keepAlive ?? true;
      const keepAliveInterval = Math.max(1, Math.floor(this.config.keepAliveInterval ?? 60));
      const sshTmuxDetachOtherClients = useSettingsStore.getState().sshTmuxDetachOtherClients;
      const requestedBackgroundMode = this.backgroundModeEnabled;
      const requestedTmuxPersistence = (requestedBackgroundMode || IS_IOS) && this.tmuxPersistenceEnabled;
      const tmuxAttachOnly = requestedTmuxPersistence && this.tmuxAttachOnly;
      if (tmuxAttachOnly && loginConfig.username !== this.config.username) {
        throw createConnectionFailure("AUTH_REJECTED", tCurrent("请使用与后台会话相同的 SSH 用户连接。"), "authentication");
      }
      this.sshLoginUser = loginConfig.username;
      this.tmuxTargetKey = getSshTmuxTargetKey(loginConfig, actualRoute);
      if (this.agent && this.agent.target !== this.tmuxTargetKey) {
        throw createConnectionFailure("CONFIG_INVALID", "SSH_AGENT_TARGET_CHANGED", "authentication");
      }

      const openResult = await invokeTauriSerialized<SshSessionOpenResult>(`ssh-tab:${this.logicalSessionKey}:lifecycle`, "create_ssh_session", {
        sessionId: this.requestedSessionId,
        config: {
          ...loginConfig,
          ...route,
          client_session_key: this.logicalSessionKey,
          keep_alive: shouldSendKeepAlive ? keepAlive : undefined,
          keep_alive_interval: shouldSendKeepAlive ? keepAliveInterval : undefined,
          initial_cols: initialSize.cols,
          initial_rows: initialSize.rows,
          background_mode: requestedBackgroundMode,
          agent_session: this.agent?.id,
          agent_name: this.agent?.name,
          tmux_persistence: requestedTmuxPersistence,
          tmux_session_name: this.tmuxSessionName,
          tmux_attach_only: tmuxAttachOnly,
          tmux_detach_other_clients: sshTmuxDetachOtherClients,
        },
      }, {
        scope: "FE/connector/ssh/open",
        logStart: true,
        logSuccess: true,
      });
      const createdSessionId = openResult.sessionId;

      if (this.closedBeforeConnect || this.disconnected) {
        void this.closeBackendSession(createdSessionId);
        throw new Error("SSH connection was closed before initialization completed");
      }
      this.sessionId = createdSessionId;
      this.activeAgentId = openResult.agentSessionId ?? undefined;
      const attachedId = this.activeAgentId;
      if (attachedId) {
        updateAgentList(this.tmuxTargetKey, (items) => items.some((item) => item.id === attachedId)
          ? items.map((item) => item.id === attachedId ? { ...item, attachedClients: 1 } : item)
          : [...items, { id: attachedId, name: this.agent?.name, attachedClients: 1 }]);
      }
      this.tmuxPersistenceActive = requestedTmuxPersistence;
      this.appliedBackgroundModeEnabled = requestedBackgroundMode;
      this.syncBackgroundMode();
      this.lastResize = null;
      const receivedDataBeforeReady = this.hasReceivedData;
      this.readiness.mark(this.readinessCycle, "backend");
      this.readiness.mark(this.readinessCycle, "remote");
      await this.readiness.waitFor(this.readinessCycle, SSH_USABLE_CHECKPOINTS);

      logger.info("FE/connector/ssh/open", `成功连接到 ${this.config.host}:${this.config.port}`);
      this.stateEmitter.emit({
        phase: "connected",
        stage: this.readiness.has(this.readinessCycle, ["first-data"]) ? "steady" : "first-data",
        health: "healthy",
      });
      if (receivedDataBeforeReady) this.refreshTmuxSessionsAfterAttach();
      if (this.agent && this.agent.id !== "new") return;
      if (openResult.tmuxSessionRestored) {
        logger.info(
          "FE/connector/ssh/startup-command",
          `恢复已有后台会话 ${this.tmuxSessionName}（tmux），跳过 SSH 启动命令`,
        );
      } else {
        this.sendStartupCommandOnce();
      }
    } catch (error) {
      this.readiness.fail(this.readinessCycle, error);
      this.sessionId = null;
      this.tmuxPersistenceActive = false;
      this.appliedBackgroundModeEnabled = null;
      this.cleanupListeners();
      if (this.agent && !this.closedBeforeConnect && !this.disconnected) {
        const code = getErrorMessage(error);
        if (code === "SSH_AGENT_MISSING") {
          this.publishDisconnect("agent-ended");
          return;
        }
        if (code.startsWith("SSH_AGENT_")) {
          const failure = createConnectionFailure("PROTOCOL_NEGOTIATION_FAILED", code, "session");
          this.stateEmitter.emit({ phase: "failed", stage: "session", failure });
          return;
        }
      }
      if (getErrorMessage(error) === "SSH_TMUX_SESSION_NOT_FOUND") {
        this.handleMissingTmuxSession();
        return;
      }
      logger.error("FE/connector/ssh/open", "连接失败", error);
      if (!this.closedBeforeConnect && !this.disconnected) {
        const failure = classifyConnectionFailure(this.protocol, error, { stage: this.openStage });
        this.stateEmitter.emit({ phase: "failed", stage: failure.stage, reason: "SSH 连接失败", failure });
      }
      throw error;
    }
  }

  onConnectionState(handler: (event: ConnectionStateEvent) => void): () => void {
    return this.stateEmitter.subscribe(handler);
  }

  close(): void {
    this.stateEmitter.emit({ phase: "closing", stage: "closing" });
    this.closedBeforeConnect = true;
    this.passwordPromptAbort.abort();
    this.temporaryLogin = undefined;
    this.jumpLogin = {};
    this.readiness.fail(this.readinessCycle, new Error("SSH connection closed"));

    const sessionId = this.sessionId ?? this.requestedSessionId;
    void this.closeBackendSession(sessionId);
    this.cleanupListeners();
    this.pendingData = "";
    this.lastResize = null;
    this.sessionId = null;
    this.tmuxPersistenceActive = false;
    this.appliedBackgroundModeEnabled = null;
  }

  private closeBackendSession(sessionId: string): Promise<void> {
    return invokeTauriSerialized<void>(
      `ssh-tab:${this.logicalSessionKey}:lifecycle`,
      "close_ssh_session",
      { sessionId },
      { scope: "FE/connector/ssh/close" },
    ).catch((error) => {
      logger.error("FE/connector/ssh/close", "关闭连接时出错", error);
    });
  }

  async onData(handler: (data: string) => void): Promise<() => void> {
    await this.ensureEventListeners();
    const pendingData = this.pendingData;
    this.pendingData = "";
    this.dataHandler = handler;
    if (pendingData) {
      handler(pendingData);
    }
    return () => {
      if (this.dataHandler === handler) {
        this.dataHandler = null;
      }
    };
  }

  private sendStartupCommandOnce(): void {
    const sessionId = this.sessionId;
    const startupCommand = this.config.startupCommand;
    if (!sessionId || !startupCommand?.trim() || this.startupCommandSessionId === sessionId) {
      return;
    }

    this.startupCommandSessionId = sessionId;
    const normalizedCommand = startupCommand.replace(/\r\n|\n|\r/g, "\r");
    this.write(normalizedCommand.endsWith("\r") ? normalizedCommand : `${normalizedCommand}\r`);
    logger.info("FE/connector/ssh/startup-command", "SSH 启动命令已发送");
  }

  private handleDisconnect(reason: string = "unknown"): void {
    if (this.disconnected || this.closedBeforeConnect) {
      return;
    }
    this.disconnected = true;
    this.readiness.fail(this.readinessCycle, reason);
    logger.info("FE/connector/ssh/disconnect", `Handling disconnection: ${reason}`);
    this.sessionId = null;
    this.tmuxPersistenceActive = false;
    this.appliedBackgroundModeEnabled = null;
    this.cleanupListeners();
    // kill-session can close the terminal before its command response arrives.
    // Wait for that response before classifying this as an unexpected disconnect.
    if (this.endingBackgroundSession) {
      this.pendingDisconnectReason = reason;
      return;
    }
    this.publishDisconnect(reason);
  }

  private publishDisconnect(reason: string, tmuxEnded = false): void {
    if (this.agent && (reason === "agent-detached" || reason === "agent-ended")) {
      const id = this.activeAgentId ?? this.agent.id;
      if (reason === "agent-detached") {
        updateAgentList(this.tmuxTargetKey, (items) => items.map((item) =>
          item.id === id ? { ...item, attachedClients: undefined } : item));
      }
      if (reason === "agent-ended" && id !== "new") {
        updateAgentList(this.tmuxTargetKey, (ids) => ids.filter((candidate) => candidate.id !== id));
      }
      this.stateEmitter.emit({ phase: "disconnected", stage: "steady", disconnectCause: reason });
      return;
    }
    if (tmuxEnded) {
      this.stateEmitter.emit({
        phase: "disconnected",
        stage: "steady",
        disconnectCause: "tmux-ended",
      });
      return;
    }
    const classifiedFailure = classifyConnectionFailure(this.protocol, reason, {
      stage: "steady",
      fallbackCode: "REMOTE_CLOSED",
    });
    const failure = reason.startsWith("tmux-command-exit-status:") || (this.agent?.id === "new" && !this.activeAgentId)
      ? { ...classifiedFailure, retryable: false }
      : classifiedFailure;
    this.stateEmitter.emit({
      phase: "disconnected",
      stage: "steady",
      reason: "SSH 连接已断开",
      failure,
    });
  }

  private async ensureEventListeners(): Promise<void> {
    if (this.unlistenFn) {
      return;
    }
    if (!this.listenersPromise) {
      this.listenersPromise = this.setupEventListeners().catch((error) => {
        this.listenersPromise = null;
        this.readiness.fail(this.readinessCycle, error);
        throw error;
      });
    }
    await this.listenersPromise;
  }

  private async setupEventListeners(): Promise<void> {
    const eventName = `terminal-data-${this.requestedSessionId}`;
    const closeEventName = `terminal-close-${this.requestedSessionId}`;
    logger.debug("FE/connector/ssh/listen", `Listening for events: ${eventName}, ${closeEventName}`);

    let dataUnlisten: UnlistenFn | null = null;
    let closeUnlisten: UnlistenFn | null = null;
    let stageUnlisten: UnlistenFn | null = null;
    try {
      stageUnlisten = await listen<typeof this.openStage>(`terminal-stage-${this.requestedSessionId}`, ({ payload }) => {
        if (this.closedBeforeConnect || this.disconnected || this.sessionId) return;
        this.openStage = payload;
        this.stateEmitter.emit({
          phase: payload === "authentication" ? "authenticating" : "connecting",
          stage: payload,
        });
      });
      dataUnlisten = await listen<string>(eventName, (event) => {
        const data = event.payload;
        if (!data) {
          return;
        }
        if (!this.hasReceivedData) {
          this.hasReceivedData = true;
          this.readiness.mark(this.readinessCycle, "first-data");
          if (this.isConnected) {
            this.stateEmitter.emit({ phase: "connected", stage: "steady", health: "healthy" });
            this.refreshTmuxSessionsAfterAttach();
          }
        }
        if (this.dataHandler) {
          this.dataHandler(data);
        } else {
          this.pendingData = `${this.pendingData}${data}`.slice(-SSH_PENDING_DATA_LIMIT);
        }
      });
      closeUnlisten = await listen<string>(closeEventName, (event) => {
        const reason = event.payload || "unknown";
        logger.info("FE/connector/ssh/listen", `Connection closed event received: ${reason}`);
        this.handleDisconnect(reason);
      });
      this.unlistenFn = () => {
        stageUnlisten?.();
        dataUnlisten?.();
        closeUnlisten?.();
      };
      if (this.closedBeforeConnect || this.disconnected) {
        throw new Error("SSH connection closed while event listeners were registering");
      }
      logger.debug("FE/connector/ssh/listen", "SSH event listeners registered");
    } catch (error) {
      stageUnlisten?.();
      dataUnlisten?.();
      closeUnlisten?.();
      this.unlistenFn = null;
      throw error;
    }
  }

  write(data: string | Uint8Array, source?: "ai"): void {
    if (source !== "ai") {
      const sessionId = this.sessionId;
      const handoff = notifyAiTerminalInput(this, data);
      if (handoff) {
        void handoff.then(() => {
          if (this.sessionId === sessionId) this.write(data, "ai");
        });
        return;
      }
    }
    if (!this.isConnected || !this.sessionId) return;

    const sessionId = this.sessionId;
    const text = typeof data === "string" ? data : new TextDecoder().decode(data);
    
    invokeTauriSerialized(`ssh:${sessionId}:write`, "write_to_ssh_session", {
      sessionId,
      data: text,
    }, {
      scope: "FE/connector/ssh/write",
    }).catch((err) => {
      logger.error("FE/connector/ssh/write", "写入失败", err);
      if (this.sessionId === sessionId) {
        this.handleDisconnect(String(err));
      }
    });
  }

  resize(cols: number, rows: number): void {
    if (!this.isConnected || !this.sessionId) return;

    const normalizedCols = Math.max(1, Math.floor(cols));
    const normalizedRows = Math.max(1, Math.floor(rows));
    if (
      this.lastResize?.sessionId === this.sessionId
      && this.lastResize.cols === normalizedCols
      && this.lastResize.rows === normalizedRows
    ) {
      return;
    }

    const request = {
      sessionId: this.sessionId,
      cols: normalizedCols,
      rows: normalizedRows,
    };
    this.lastResize = request;

    invokeTauriSerialized(`ssh:${this.sessionId}:resize`, "resize_ssh_session", {
      sessionId: this.sessionId,
      cols: normalizedCols,
      rows: normalizedRows,
    }, {
      scope: "FE/connector/ssh/resize",
    }).catch((err) => {
      logger.error("FE/connector/ssh/resize", "调整大小失败", err);
      if (this.lastResize === request) {
        this.lastResize = null;
      }
    });
  }

  getSessionId(): string | null {
    return this.sessionId;
  }

  getConfig(): SSHConfig {
    return this.config;
  }

  private cancelLogin() {
    this.cleanupListeners();
    this.stateEmitter.emit({
      phase: "disconnected",
      stage: "authentication",
      disconnectCause: "authentication-cancelled",
    });
  }

  getJumpLoginForReconnect(): JumpLogin {
    return { ...this.jumpLogin };
  }

  getTemporaryLoginFor({ host, port, username, authType, password, proxyId }: SSHConfig): SshLoginChoice | undefined {
    if (authType === "password" && !password
      && this.routeKey !== null && this.routeKey === getSshRouteKey(proxyId, this.jumpLogin)
      && this.config.proxyId === proxyId && this.config.host === host && this.config.port === port && this.config.username === username) {
      return this.temporaryLogin;
    }
    return undefined;
  }

  setBackgroundMode(enabled: boolean): void {
    const nextEnabled = IS_SSH_BACKGROUND_MODE_SUPPORTED && enabled
      && (this.tmuxPersistenceActive || !!this.activeAgentId);
    this.backgroundModeEnabled = nextEnabled;
    this.syncBackgroundMode();
  }

  setTmuxPersistenceEnabled(enabled: boolean): void {
    this.tmuxPersistenceEnabled = enabled;
  }

  setTmuxSessionName(name: string): void {
    if (this.tmuxPersistenceActive) {
      return;
    }
    this.tmuxSessionName = name;
  }

  applyBackgroundRename(provider: "agent" | "tmux", previous: string, name: string): void {
    if (provider === "agent") {
      if (this.agent && (this.activeAgentId ?? this.agent.id) === previous) {
        this.agent = { ...this.agent, name };
      }
    } else if (this.tmuxSessionName === previous) {
      this.tmuxSessionName = name;
    }
  }

  getSshRouteKey(): string | null {
    return this.routeKey;
  }

  getSshLoginUser(): string | undefined {
    return this.sshLoginUser;
  }

  getTmuxTargetKey(): string {
    return this.tmuxTargetKey;
  }

  private refreshTmuxSessionsAfterAttach(): void {
    if (this.tmuxPersistenceActive) {
      void this.checkTmuxCapability().catch(() => {});
    }
  }

  private handleMissingTmuxSession(): void {
    removeCachedSshTmuxSession(this.tmuxTargetKey, this.tmuxSessionName);
    if (!this.closedBeforeConnect) this.publishDisconnect("tmux-session-ended", true);
  }

  getActiveAgentId(): string | undefined {
    return this.isConnected ? this.activeAgentId : undefined;
  }

  getActiveAgentName(): string | undefined {
    return this.getActiveAgentId() ? this.agent?.name ?? undefined : undefined;
  }

  detachAgent(): void {
    if (this.getActiveAgentId()) this.write("\x1d");
  }

  async listAgentSessions(): Promise<SshAgentListing> {
    const sessionId = this.sessionId;
    if (!sessionId || !this.isConnected) throw new Error("SSH_AGENT_DISCONNECTED");
    return cacheAgentList(this.tmuxTargetKey, async () => {
      const listing = await invokeTauri<SshAgentListing>("list_ssh_agent_sessions", { sessionId });
      if (sessionId !== this.sessionId || !this.isConnected) throw new Error("SSH_AGENT_DISCONNECTED");
      return listing;
    });
  }

  async inspectAgentInstall(): Promise<SshAgentInstallPlan> {
    const sessionId = this.sessionId;
    if (!sessionId || !this.isConnected) throw new Error("SSH_AGENT_DISCONNECTED");
    const plan = await invokeTauri<SshAgentInstallPlan>("inspect_ssh_agent_install", { sessionId });
    if (sessionId !== this.sessionId || !this.isConnected) throw new Error("SSH_AGENT_DISCONNECTED");
    return plan;
  }

  async installAgent(token: string): Promise<void> {
    const sessionId = this.sessionId;
    if (!sessionId || !this.isConnected) throw new Error("SSH_AGENT_DISCONNECTED");
    await invokeTauri<void>("install_ssh_agent", { sessionId, token });
    if (sessionId !== this.sessionId || !this.isConnected) throw new Error("SSH_AGENT_INSTALL_UNKNOWN");
  }

  async checkTmuxCapability(): Promise<SshTmuxCapability> {
    if (!this.isConnected || !this.sessionId) {
      throw new Error("SSH 会话尚未连接");
    }

    const sessionId = this.sessionId;
    return cacheSshTmuxSessions(this.tmuxTargetKey, () => invokeTauri<SshTmuxCapability>("check_ssh_tmux_capability", {
      sessionId,
    }, {
      scope: "FE/connector/ssh/tmux-capability",
    }));
  }

  isTmuxPersistenceActive(): boolean {
    return this.tmuxPersistenceActive;
  }

  async aiTmuxPane(action: "read" | "send" | "interrupt", paneId?: string, data?: string): Promise<AiTmuxPaneSnapshot> {
    if (!this.isConnected || !this.sessionId || !this.tmuxPersistenceActive) {
      throw new Error("SSH tmux session is no longer connected");
    }
    const sessionId = this.sessionId;
    return invokeTauriSerialized<AiTmuxPaneSnapshot>(`ssh:${sessionId}:ai-tmux`, "ai_ssh_tmux_pane", {
      sessionId, paneId: paneId ?? null, action, data: data ?? null,
    });
  }

  async exitTmuxCopyMode(): Promise<void> {
    if (!this.isConnected || !this.sessionId || !this.tmuxPersistenceActive) {
      return;
    }

    const sessionId = this.sessionId;
    await invokeTauriSerialized(`ssh:${sessionId}:tmux-copy-mode-exit`, "exit_ssh_tmux_copy_mode", {
      sessionId,
    }, {
      scope: "FE/connector/ssh/tmux-copy-mode-exit",
    });
  }

  async killBackgroundSession(): Promise<void> {
    if (this.endingBackgroundSession) {
      throw new Error("SSH_BACKGROUND_ENDING");
    }
    const agentId = this.getActiveAgentId();
    if (!this.isConnected || !this.sessionId || !(this.tmuxPersistenceActive || agentId)) {
      throw new Error("SSH_BACKGROUND_NOT_ATTACHED");
    }

    this.endingBackgroundSession = true;
    this.pendingDisconnectReason = null;
    try {
      if (agentId) {
        await invokeTauri<string>("manage_ssh_agent_session", {
          sessionId: this.sessionId, action: { type: "delete", id: agentId },
        });
        this.backgroundModeEnabled = false;
        this.handleDisconnect("agent-ended");
        if (!this.closedBeforeConnect) this.publishDisconnect("agent-ended");
        return;
      }
      await invokeTauri<void>("kill_ssh_tmux_session", {
        sessionId: this.sessionId,
      }, {
        scope: "FE/connector/ssh/tmux-kill",
      });
      this.backgroundModeEnabled = false;
      this.tmuxPersistenceEnabled = false;
      removeCachedSshTmuxSession(this.tmuxTargetKey, this.tmuxSessionName);
      this.handleDisconnect("tmux-session-ended");
      if (!this.closedBeforeConnect) this.publishDisconnect("tmux-session-ended", true);
    } catch (error) {
      if (this.pendingDisconnectReason !== null && !this.closedBeforeConnect) {
        this.publishDisconnect(this.pendingDisconnectReason);
      }
      throw error;
    } finally {
      this.endingBackgroundSession = false;
      this.pendingDisconnectReason = null;
    }
  }

  private syncBackgroundMode(): void {
    if (!IS_SSH_BACKGROUND_MODE_SUPPORTED) return;
    const sessionId = this.sessionId;
    if (
      !sessionId
      || this.backgroundModeUpdatePending
      || this.appliedBackgroundModeEnabled === this.backgroundModeEnabled
    ) {
      return;
    }

    const requestedEnabled = this.backgroundModeEnabled;
    const request = invokeTauriSerialized(`ssh:${sessionId}:background-mode`, "set_ssh_background_mode", {
      sessionId,
      enabled: requestedEnabled,
    }, {
      scope: "FE/connector/ssh/background-mode",
    }).then(() => {
      if (this.sessionId === sessionId) {
        this.appliedBackgroundModeEnabled = requestedEnabled;
      }
    }).catch((error) => {
      logger.error("FE/connector/ssh/background-mode", "更新 SSH 后台模式失败", error);
    }).finally(() => {
      if (this.backgroundModeUpdatePending === request) {
        this.backgroundModeUpdatePending = null;
      }
      // Only drain a newer user selection. A rejected request must not resubmit itself.
      if (this.sessionId === sessionId && this.backgroundModeEnabled !== requestedEnabled) {
        this.syncBackgroundMode();
      }
    });
    this.backgroundModeUpdatePending = request;
  }

  private cleanupListeners(): void {
    if (this.unlistenFn) {
      try {
        this.unlistenFn();
      } catch (error) {
        logger.warn("FE/connector/ssh/close", "取消事件监听失败", error);
      }
      this.unlistenFn = null;
    }
    this.listenersPromise = null;
    this.dataHandler = null;
  }
}
