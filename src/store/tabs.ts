import { create } from "zustand";
import { tCurrent } from "@/i18n";
import type { ConnectionStateEvent, ITerminalConnector, SessionConnectionStatus, SessionConnector, SessionProtocol } from "@/types/terminal";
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
 * Session 生命周期回调接口
 * 由 TabBar 实现并注册，用于集中管理 pane 生命周期
 */
export interface SessionLifecycleCallbacks {
  /** 当新 session 被创建时调用 */
  onSessionCreated: (sessionId: string) => void;
  /** 当 session 被移除时调用 */
  onSessionRemoved: (sessionId: string) => void;
  /** 当焦点 session 变化时调用（关闭会话后切换到其他会话） */
  onFocusSessionChanged: (sessionId: string) => void;
  /** 当最后一个 session 被关闭时调用 */
  onAllSessionsClosed: () => void;
}

// 全局回调引用（由 TabBar 设置）
let sessionLifecycleCallbacks: SessionLifecycleCallbacks | null = null;

/**
 * 注册 session 生命周期回调
 * 由 TabBar 在挂载时调用
 */
export function registerSessionLifecycleCallbacks(callbacks: SessionLifecycleCallbacks) {
  sessionLifecycleCallbacks = callbacks;
  logger.debug("FE/store/tabs", "Session lifecycle callbacks registered");
}

/**
 * 注销 session 生命周期回调
 * 由 TabBar 在卸载时调用
 */
export function unregisterSessionLifecycleCallbacks() {
  sessionLifecycleCallbacks = null;
  logger.debug("FE/store/tabs", "Session lifecycle callbacks unregistered");
}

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

export interface AddSessionOptions {
  /** 跳过默认的窗格生命周期处理，由调用方一次性恢复完整布局。 */
  notifyLifecycle?: boolean;
}

export interface RemoveSessionOptions {
  /** 跳过默认的窗格生命周期处理，用于回滚尚未挂载的批量会话。 */
  notifyLifecycle?: boolean;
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
  addTab: (tabData: Partial<TabWorkspace>) => string;
  removeTab: (id: string) => void;
  setActiveTabId: (id: string | null) => void;
  updateTab: (id: string, updates: Partial<Pick<TabWorkspace, "title">>) => void;
  setTabPinned: (id: string, pinned: boolean) => void;
  reorderTabs: (orderedIds: string[]) => void;
  closeOtherTabs: (id: string) => void;
  closeLeftTabs: (id: string) => void;
  closeRightTabs: (id: string) => void;
  closeAllTabs: () => void;

  // --- Sessions ---
  sessions: TerminalSession[];
  /** 
   * 操作权（焦点）：决定快捷命令栏和历史命令栏的发送目标
   */
  focusSessionId: string | null;
  connectionError: SessionConnectionError | null;

  /** 主动创建新会话（带连接器） */
  addSession: (
    sessionData: Omit<TerminalSession, "id" | "connector" | "connectionStatus">,
    options?: AddSessionOptions,
  ) => string;
  removeSession: (id: string, options?: RemoveSessionOptions) => void;
  setFocusSession: (id: string | null) => void;
  updateSession: (id: string, updates: Partial<Omit<TerminalSession, "id" | "connector">>) => void;
  
  /** 获取所有会话的连接器 */
  getAllConnectors: () => ITerminalConnector[];
  /** 在当前标签内重新建立连接 */
  reconnectSession: (sessionId: string) => void;
  /** 清除最近一次连接失败提示 */
  clearConnectionError: () => void;
}

export const useTabsStore = create<TabsState>()(
  (set, get) => {
      const connectionSupervisor = new ConnectionSupervisor();
      type ReconnectTrigger = "manual" | "automatic" | "local";
      let replaceConnector: (sessionId: string, trigger: ReconnectTrigger) => Promise<void>;

      const applyConnectionState = (sessionId: string, event: ConnectionStateEvent) => {
        const now = Date.now();
        let shouldReconnectLocal = false;
        set((state) => ({
          sessions: state.sessions.map((session) => {
            if (session.id !== sessionId) return session;
            const isRecoveringLocal = session.type === "local" && !session.config?.interactiveStartup
              && event.phase === "disconnected";
            shouldReconnectLocal = isRecoveringLocal;
            const visibleEvent: ConnectionStateEvent = isRecoveringLocal
              ? {
                  ...event,
                  phase: "reconnecting",
                  stage: "transport",
                  health: "degraded",
                  terminal: false,
                  failure: undefined,
                  reason: undefined,
                  technicalDetails: undefined,
                }
              : event;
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
              ...(visibleEvent.disconnectCause === "tmux-ended" ? {
                sshBackgroundModeEnabled: false,
                sshTmuxPersistenceEnabled: false,
                sshTmuxAttachOnly: false,
              } : {}),
              connectionStatus: {
                ...session.connectionStatus,
                ...visibleEvent,
                changedAt: now,
                connectedAt: event.phase === "connected" ? now : session.connectionStatus.connectedAt,
                attempt: event.attempt ?? session.connectionStatus.attempt,
                terminal: visibleEvent.terminal,
                reason: visibleEvent.reason,
                disconnectCause: visibleEvent.disconnectCause,
                technicalDetails: visibleEvent.technicalDetails,
                failure: visibleEvent.failure,
                retryAt: visibleEvent.retryAt,
                retryAttempt: visibleEvent.retryAttempt,
                retryPending: visibleEvent.retryPending,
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
              title: tCurrent("本地终端已退出"),
              message: session.title,
            });
          }
        }

        if (shouldReconnectLocal) {
          logger.info("FE/store/tabs/local-reconnect", `Local session ${sessionId} disconnected, recreating`);
          window.setTimeout(() => {
            void replaceConnector(sessionId, "local");
          }, 0);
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
        const initialAttempt = get().sessions.find((session) => session.id === sessionId)
          ?.connectionStatus.attempt ?? 0;
        connectionQualityScheduler.register(sessionId, connector);
        return connectionSupervisor.register({
          sessionId,
          protocol: connector.protocol,
          connector,
          initialAttempt,
          reconnecting,
          preserveRetryCount,
          onState: (event) => {
            applyConnectionState(sessionId, event);
            if (!event.terminal || !event.failure) {
              return;
            }
            const session = get().sessions.find((candidate) => candidate.id === sessionId);
            const isRecoveringLocal = session?.type === "local" && !session.config?.interactiveStartup
              && event.phase === "disconnected";
            if (session && !isRecoveringLocal) {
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
        focusSessionId: null,
        connectionError: null,

        addSession: (sessionData, options) => {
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
            focusSessionId: id,
            connectionError: null,
          }));
          const generation = attachConnection(id, connector, false, false);
          connectionQualityScheduler.setFocusedSession(id);

          // 通知生命周期回调（由 TabBar 处理 pane 创建）
          if (options?.notifyLifecycle !== false && sessionLifecycleCallbacks) {
            sessionLifecycleCallbacks.onSessionCreated(id);
          }

          // 异步打开 Tauri 侧的 PTY 进程
          openConnector(id, connector, generation).catch((error: unknown) => {
            logger.error("FE/store/tabs/open-error", getOpenFailureLogLabel(sessionData.type), {error});
          });

          // 返回新创建的会话 ID
          return id;
        },

        removeSession: (id, options) => {
          const targetSession = get().sessions.find(s => s.id === id);
          const remainingCount = get().sessions.length - 1;
          connectionSupervisor.unregister(id);
          connectionQualityScheduler.unregister(id);
          
          // 1. 先触发连接器的资源回收逻辑（通知 Rust 关闭进程）
          if (targetSession?.connector) {
            targetSession.connector.close();
          }

          // 2. 先更新状态，计算新的焦点会话
          let nextFocusId: string | null = null;
          
          set((state) => {
            const newSessions = state.sessions.filter(s => s.id !== id);
            let newFocusId = state.focusSessionId;

            // 处理焦点状态切换逻辑
            if (state.focusSessionId === id) {
              newFocusId = newSessions.length > 0 
                ? newSessions[newSessions.length - 1].id 
                : null;
            }

            // 保存新的焦点 ID 用于后续回调
            nextFocusId = newFocusId;

            return {
              sessions: newSessions,
              focusSessionId: newFocusId,
            };
          });
          connectionQualityScheduler.setFocusedSession(nextFocusId);

          // 3. 通知生命周期回调（状态更新后触发，确保 TabBar 能获取最新状态）
          if (options?.notifyLifecycle !== false && sessionLifecycleCallbacks) {
            sessionLifecycleCallbacks.onSessionRemoved(id);
            
            if (remainingCount === 0) {
              sessionLifecycleCallbacks.onAllSessionsClosed();
            } else if (nextFocusId) {
              // 焦点会话变化，通知 TabBar 重新绑定 pane
              sessionLifecycleCallbacks.onFocusSessionChanged(nextFocusId);
            }
          }
        },

        addTab: (tabData) => {
          const id = tabData.id || Math.random().toString(36).substring(2, 11);
          const title = tabData.title || "Terminal";
          const tab = { id, title, pinned: tabData.pinned };

          set((state) => ({
            tabs: tab.pinned
              ? [...state.tabs.filter((item) => item.pinned), tab, ...state.tabs.filter((item) => !item.pinned)]
              : [...state.tabs, tab],
            activeTabId: id,
          }));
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

        closeOtherTabs: (id) => {
          set((state) => {
            const newTabs = state.tabs.filter(t => t.id === id);
            return {
              tabs: newTabs,
              activeTabId: id,
            };
          });
        },

        closeLeftTabs: (id) => {
          set((state) => {
            const index = state.tabs.findIndex(t => t.id === id);
            if (index <= 0) return state;
            const newTabs = state.tabs.slice(index);
            return {
              tabs: newTabs,
              activeTabId: state.activeTabId && newTabs.some(t => t.id === state.activeTabId) ? state.activeTabId : id,
            };
          });
        },

        closeRightTabs: (id) => {
          set((state) => {
            const index = state.tabs.findIndex(t => t.id === id);
            if (index === -1 || index === state.tabs.length - 1) return state;
            const newTabs = state.tabs.slice(0, index + 1);
            return {
              tabs: newTabs,
              activeTabId: state.activeTabId && newTabs.some(t => t.id === state.activeTabId) ? state.activeTabId : id,
            };
          });
        },

        closeAllTabs: () => {
          set({ tabs: [], activeTabId: null });
        },

        setFocusSession: (id) => {
          set({ focusSessionId: id });
          connectionQualityScheduler.setFocusedSession(id);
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
            .filter((connector): connector is ITerminalConnector => connector !== undefined && connector.protocol !== "rdp" && connector.protocol !== "vnc");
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

// 为兼容旧代码，添加 getter 拦截
Object.defineProperty(useTabsStore.getState(), 'activeSessionId', {
  get() {
    return this.focusSessionId;
  },
  set(value: string | null) {
    this.focusSessionId = value;
  },
  configurable: true,
});
