import { create } from "zustand";
import { tCurrent } from "@/i18n";
import type { ConnectionStateEvent, SessionConnectionStatus, SessionConnector, SessionProtocol } from "@/types/terminal";
import { logger } from "@/lib/logger";
import { createConnector, type SessionCreationData } from "@/connectors/ConnectorFactory";
import {
  getConnectionErrorPresentation,
  getOpenFailureLogLabel,
  getSessionTargetLabel,
  type SessionConnectionError,
} from "@/services/connectionErrorService";
import { ConnectionSupervisor } from "@/services/connection/ConnectionSupervisor";
import { connectionQualityScheduler } from "@/services/connection/ConnectionQualityScheduler";
import { useNotificationsStore } from "@/store/notifications";

/**
 * 终端会话配置接口
 * 从 ConnectorFactory 复用 SessionCreationData
 */
export type SessionConfig = NonNullable<SessionCreationData["config"]>;

/**
 * 终端会话对象定义
 */
export interface TerminalSession {
  id: string;
  title: string;
  type: SessionProtocol;
  /** 连接器实例（仅存在于内存中，不持久化） */
  connector?: SessionConnector;
  cwd?: string;
  host?: string;
  config?: SessionConfig;
  connectionStatus: SessionConnectionStatus;
  /** 当前 SSH 会话是否启用窗口内后台保活。 */
  sshBackgroundModeEnabled?: boolean;
  /** 下一次连接时是否由 tmux 承载，以便断开后恢复。 */
  sshTmuxPersistenceEnabled?: boolean;
  /** 当前 SSH 连接是否确实已附着 tmux 会话。 */
  sshTmuxPersistenceActive?: boolean;
  /** 同一标签重连时复用的远端 tmux 会话名。 */
  sshTmuxSessionName?: string;
  sshTmuxAttachOnly?: boolean;
  /** 当前连接的远端 tmux 创建时间，用于区分同名重建的会话。 */
  sshTmuxSessionCreatedAt?: number;
}

// SessionConnectionError 类型从 connectionErrorService 导入
export type { SessionConnectionError };

export interface TabWorkspace {
  id: string;
  title: string;
  pinned?: boolean;
}

function getNextTabId(tabs: TabWorkspace[], removedId: string): string | null {
  const remainingTabs = tabs.filter((tab) => tab.id !== removedId);
  return remainingTabs.length > 0 ? remainingTabs[remainingTabs.length - 1].id : null;
}

/**
 * 状态机接口定义
 */
interface TabsState {
  // --- Workspace Tabs ---
  tabs: TabWorkspace[];
  activeTabId: string | null;
  addTab: (tabData: Partial<TabWorkspace>, afterTabId?: string) => string;
  removeTab: (id: string) => void;
  setActiveTabId: (id: string | null) => void;
  updateTab: (id: string, updates: Partial<Pick<TabWorkspace, "title">>) => void;
  setTabPinned: (id: string, pinned: boolean) => void;
  reorderTabs: (orderedIds: string[]) => void;

  // --- Sessions ---
  sessions: TerminalSession[];
  connectionError: SessionConnectionError | null;

  /** 主动创建新会话（带连接器） */
  addSession: (
    sessionData: Omit<TerminalSession, "id" | "connector" | "connectionStatus">,
  ) => string;
  removeSession: (id: string) => void;
  updateSession: (id: string, updates: Partial<Omit<TerminalSession, "id" | "connector">>) => void;
  
  /** 获取所有会话的连接器 */
  getAllConnectors: () => SessionConnector[];
  /** 在当前标签内重新建立连接 */
  reconnectSession: (sessionId: string) => void;
  /** 清除最近一次连接失败提示 */
  clearConnectionError: () => void;
}

export const useTabsStore = create<TabsState>()(
  (set, get) => {
      const connectionSupervisor = new ConnectionSupervisor();
      type ReconnectTrigger = "manual" | "automatic";
      let replaceConnector: (sessionId: string, trigger: ReconnectTrigger) => Promise<void>;

      const applyConnectionState = (sessionId: string, event: ConnectionStateEvent) => {
        const now = Date.now();
        set((state) => ({
          sessions: state.sessions.map((session) => {
            if (session.id !== sessionId) return session;
            const sshTmuxPersistenceActive = session.type === "ssh"
              ? event.phase === "connected"
                ? session.connector?.isTmuxPersistenceActive?.() === true
                : ["disconnected", "failed", "closing"].includes(event.phase)
                  ? false
                  : session.sshTmuxPersistenceActive
              : undefined;
            return {
              ...session,
              ...(session.type === "ssh" ? { sshTmuxPersistenceActive } : {}),
              ...(event.disconnectCause === "tmux-ended" ? {
                sshBackgroundModeEnabled: false,
                sshTmuxPersistenceEnabled: false,
                sshTmuxAttachOnly: false,
              } : {}),
              connectionStatus: {
                ...session.connectionStatus,
                ...event,
                changedAt: now,
                connectedAt: event.phase === "connected" ? now : session.connectionStatus.connectedAt,
                attempt: event.attempt ?? session.connectionStatus.attempt,
                terminal: event.terminal,
                reason: event.reason,
                disconnectCause: event.disconnectCause,
                technicalDetails: event.technicalDetails,
                failure: event.failure,
                retryAt: event.retryAt,
                retryAttempt: event.retryAttempt,
                retryPending: event.retryPending,
              },
            };
          }),
        }));

        if (event.phase === "connected") {
          connectionQualityScheduler.refreshSession(sessionId);
        }

        if (event.disconnectCause === "local-exited" && !document.querySelector(`[data-session-id="${sessionId}"]`)) {
          const session = get().sessions.find((entry) => entry.id === sessionId);
          if (session) {
            useNotificationsStore.getState().addNotification({
              type: "info",
              source: "terminal",
              title: event.retryAttempt ? tCurrent("本地终端连续快速退出，已停止自动重启。") : tCurrent("本地终端已退出"),
              message: session.title,
            });
          }
        }
      };

      const publishConnectionError = (
        sessionData: Omit<TerminalSession, "id" | "connector" | "connectionStatus">,
        sessionId: string,
        error: unknown,
      ) => {
        const errorPresentation = getConnectionErrorPresentation(sessionData.type, error);
        set((state) => {
          if (!state.sessions.some((session) => session.id === sessionId)) {
            return state;
          }
          return {
            connectionError: {
              sessionId,
              sessionTitle: sessionData.title,
              sessionType: sessionData.type,
              sessionTarget: getSessionTargetLabel(sessionData),
              summary: errorPresentation.summary,
              guidance: errorPresentation.guidance,
              technicalDetails: errorPresentation.technicalDetails,
              failure: errorPresentation.failure,
            },
          };
        });
      };

      const attachConnection = (
        sessionId: string,
        connector: SessionConnector,
        reconnecting: boolean,
        preserveRetryCount: boolean,
      ): number => {
        const current = get().sessions.find((session) => session.id === sessionId);
        connectionQualityScheduler.register(sessionId, connector);
        return connectionSupervisor.register({
          sessionId,
          protocol: connector.protocol,
          connector,
          initialAttempt: current?.connectionStatus.attempt ?? 0,
          restartLocalOnDisconnect: current?.type === "local" && !current.config?.interactiveStartup,
          reconnecting,
          preserveRetryCount,
          onState: (event) => {
            applyConnectionState(sessionId, event);
            if (!event.terminal || !event.failure) {
              return;
            }
            const session = get().sessions.find((candidate) => candidate.id === sessionId);
            if (session) {
              publishConnectionError(session, sessionId, event.failure);
            }
          },
          onReconnect: () => replaceConnector(sessionId, "automatic"),
        });
      };

      const openConnector = async (
        sessionId: string,
        connector: SessionConnector,
        generation: number,
      ): Promise<void> => {
        try {
          await connector.open();
        } catch (error) {
          if (connectionSupervisor.isCurrent(sessionId, generation)) {
            if (!connectionSupervisor.hasReportedFailure(sessionId, generation)) {
              connectionSupervisor.reportFailure(sessionId, generation, error);
            }
          }
          throw error;
        }
      };

      replaceConnector = async (sessionId, trigger) => {
        const currentSession = get().sessions.find((session) => session.id === sessionId);
        if (!currentSession) {
          throw new Error(`Session ${sessionId} not found`);
        }

        if (trigger === "manual") {
          connectionSupervisor.resetRetryState(sessionId);
        }

        const oldConnector = currentSession.connector;
        let newConnector: SessionConnector;
        try {
          newConnector = createConnector(
            currentSession as SessionCreationData,
            sessionId,
            trigger === "automatic" ? oldConnector : undefined,
          );
        } catch (error) {
          const generation = connectionSupervisor.getGeneration(sessionId);
          if (generation !== undefined) {
            connectionSupervisor.reportFailure(sessionId, generation, error);
          }
          throw error;
        }
        set((state) => ({
          sessions: state.sessions.map((session) => session.id === sessionId ? {
            ...session,
            connector: newConnector,
            ...(session.type === "ssh" ? { sshTmuxPersistenceActive: false, sshTmuxSessionCreatedAt: undefined } : {}),
            connectionStatus: {
              ...session.connectionStatus,
              phase: "reconnecting",
              stage: "transport",
              health: "degraded",
              terminal: false,
              failure: undefined,
              reason: undefined,
              technicalDetails: undefined,
              retryAt: undefined,
              retryAttempt: trigger === "automatic" ? session.connectionStatus.retryAttempt : undefined,
              retryPending: false,
              changedAt: Date.now(),
            },
          } : session),
          connectionError: null,
        }));

        const generation = attachConnection(
          sessionId,
          newConnector,
          true,
          trigger === "automatic",
        );
        oldConnector?.close();
        await openConnector(
          sessionId,
          newConnector,
          generation,
        );
      };

      return {
        tabs: [],
        activeTabId: null,
        
        sessions: [],
        connectionError: null,

        addSession: (sessionData) => {
          // 生成随机 ID
          const id = Math.random().toString(36).substring(2, 11);

          const connector = createConnector(sessionData as SessionCreationData, id);

          const newSession: TerminalSession = {
            ...sessionData,
            id,
            connector,
            ...(sessionData.type === "ssh" ? {
              sshBackgroundModeEnabled: sessionData.sshBackgroundModeEnabled ?? false,
              sshTmuxPersistenceEnabled: sessionData.sshTmuxPersistenceEnabled ?? false,
              sshTmuxPersistenceActive: false,
              sshTmuxSessionName: sessionData.sshTmuxSessionName ?? id,
            } : {}),
            connectionStatus: {
              phase: "idle",
              stage: "idle",
              health: "unknown",
              changedAt: Date.now(),
              attempt: 0,
            },
          };

          // 更新状态机
          set((state) => ({
            sessions: [...state.sessions, newSession],
            connectionError: null,
          }));
          const generation = attachConnection(id, connector, false, false);

          // 异步打开 Tauri 侧的 PTY 进程
          openConnector(id, connector, generation).catch((error: unknown) => {
            logger.error("FE/store/tabs/open-error", getOpenFailureLogLabel(sessionData.type), {error});
          });

          // 返回新创建的会话 ID
          return id;
        },

        removeSession: (id) => {
          const targetSession = get().sessions.find(s => s.id === id);
          if (!targetSession) return;
          connectionSupervisor.unregister(id);
          connectionQualityScheduler.unregister(id);
          
          // 1. 先触发连接器的资源回收逻辑（通知 Rust 关闭进程）
          if (targetSession?.connector) {
            targetSession.connector.close();
          }

          set((state) => ({
            sessions: state.sessions.filter((session) => session.id !== id),
            connectionError: state.connectionError?.sessionId === id ? null : state.connectionError,
          }));
        },

        addTab: (tabData, afterTabId) => {
          const id = tabData.id || Math.random().toString(36).substring(2, 11);
          const title = tabData.title || "Terminal";
          const tab = { id, title, pinned: tabData.pinned };

          set((state) => {
            const tabs = [...state.tabs];
            const anchor = afterTabId ? tabs.findIndex((item) => item.id === afterTabId) : -1;
            // 固定标签始终排在前面，从固定工作区分出的普通标签放在普通区最左侧。
            let index = tabs.length;
            if (anchor >= 0 && Boolean(tabs[anchor].pinned) === Boolean(tab.pinned)) {
              index = anchor + 1;
            } else if (tab.pinned || anchor >= 0) {
              const firstUnpinned = tabs.findIndex((item) => !item.pinned);
              if (firstUnpinned >= 0) index = firstUnpinned;
            }
            tabs.splice(index, 0, tab);
            return { tabs, activeTabId: id };
          });
          return id;
        },

        removeTab: (id) => {
          set((state) => {
            const newTabs = state.tabs.filter(t => t.id !== id);
            let newActiveId = state.activeTabId;
            if (state.activeTabId === id) {
              newActiveId = getNextTabId(state.tabs, id);
            }
            return {
              tabs: newTabs,
              activeTabId: newActiveId,
            };
          });
        },

        setActiveTabId: (id) => {
          set({ activeTabId: id });
        },

        updateTab: (id, updates) => {
          set((state) => ({
            tabs: state.tabs.map((tab) =>
              tab.id === id ? { ...tab, ...updates } : tab
            ),
          }));
        },

        setTabPinned: (id, pinned) => {
          set((state) => {
            const tab = state.tabs.find((item) => item.id === id);
            if (!tab || Boolean(tab.pinned) === pinned) return state;
            const otherTabs = state.tabs.filter((item) => item.id !== id);
            return {
              tabs: [
                ...otherTabs.filter((item) => item.pinned),
                { ...tab, pinned },
                ...otherTabs.filter((item) => !item.pinned),
              ],
            };
          });
        },

        reorderTabs: (orderedIds) => {
          set((state) => {
            const tabMap = new Map(state.tabs.map(t => [t.id, t]));
            const reordered = orderedIds.map(id => tabMap.get(id)).filter((t): t is TabWorkspace => t !== undefined);
            if (reordered.length !== state.tabs.length) return state;
            return { tabs: [...reordered.filter((tab) => tab.pinned), ...reordered.filter((tab) => !tab.pinned)] };
          });
        },

        updateSession: (id, updates) => {
          set((state) => ({
            sessions: state.sessions.map(session =>
              session.id === id ? { ...session, ...updates } : session
            ),
          }));
        },

        getAllConnectors: () => {
          return get().sessions
            .map(session => session.connector)
            .filter((connector): connector is SessionConnector => connector !== undefined);
        },

        reconnectSession: (sessionId) => {
          void replaceConnector(sessionId, "manual").catch((error: unknown) => {
            logger.error("FE/store/tabs/reconnect", "Failed to reconnect session", { error });
          });
        },

        clearConnectionError: () => {
          set({ connectionError: null });
        },

      };
    }
);
