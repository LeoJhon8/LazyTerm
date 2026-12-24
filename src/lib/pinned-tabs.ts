import { toast } from "@/components/ui/toast";
import { SshConnector } from "@/connectors/SshConnector";
import { tCurrent } from "@/i18n";
import { logger } from "@/lib/logger";
import type { StoredWorkspaceTemplate } from "@/lib/local-terminal-migration";
import { captureWorkspaceLayout, launchWorkspaceTemplate, secureRemoteSessionConfig } from "@/lib/workspace-template";
import { appStorage } from "@/services/appStorage";
import { useCredentialsStore } from "@/store/credentials";
import { usePanesStore } from "@/store/panes";
import { useTabsStore, type SessionConfig, type TabWorkspace, type TerminalSession } from "@/store/tabs";
import type { WorkspaceTemplateSession } from "@/types/workspace-template";

const STORAGE_KEY = "lazy-term-pinned-tabs";

interface SavedPinnedTab {
  id: string;
  title: string;
  workspace: StoredWorkspaceTemplate;
}

const pendingCredentialSaves = new WeakMap<SessionConfig, Promise<void>>();

function saveSessionCredential(session: TerminalSession): Promise<void> | undefined {
  const config = session.config;
  if (!config) return;
  const ssh = config.sshConfig;
  if (!(ssh?.password || ssh?.privateKey || ssh?.privateKeyPassphrase || config.rdpConfig?.password || config.vncConfig?.password)) return;

  const pending = pendingCredentialSaves.get(config);
  if (pending) return pending;

  const save = secureRemoteSessionConfig(session, true)
    .then((secured) => {
      const tabs = useTabsStore.getState();
      if (tabs.sessions.find((item) => item.id === session.id)?.config === config) {
        tabs.updateSession(session.id, { config: { ...config, ...secured } });
      }
    })
    .finally(() => pendingCredentialSaves.delete(config));
  pendingCredentialSaves.set(config, save);
  return save;
}

export async function togglePinnedTab(id: string) {
  const tabs = useTabsStore.getState();
  const tab = tabs.tabs.find((item) => item.id === id);
  if (!tab) return;

  if (tab.pinned) {
    tabs.setTabPinned(id, false);
    return;
  }

  try {
    const { entries } = captureWorkspaceLayout(id);
    await Promise.all(entries.map(({ session }) => saveSessionCredential(session)));
    tabs.setTabPinned(id, true);
  } catch (error) {
    logger.error("FE/pinned-tabs", "Failed to pin tab", { error });
    toast.error(tCurrent("无法固定标签页：{name}", { name: tab.title }));
  }
}

function captureSshLogin(session: TerminalSession): TerminalSession {
  const { config, connector, connectionStatus } = session;
  if (!config?.sshConfig || !(connector instanceof SshConnector) || connectionStatus.phase !== "connected") return session;

  const login = connector.getTemporaryLoginFor(config.sshConfig);
  if (!login || !("credentialId" in login)) return session;
  const { credentialId, username } = login;
  if (config.sshConfig.credentialId === credentialId && config.sshConfig.username === username) return session;

  const updated = { ...config, sshConfig: { ...config.sshConfig, credentialId, username } };
  useTabsStore.getState().updateSession(session.id, { config: updated });
  return { ...session, config: updated };
}

function captureSession(session: TerminalSession, key: string): WorkspaceTemplateSession {
  const config = session.config && { ...session.config };
  if (config?.sshConfig) {
    config.sshConfig = {
      ...config.sshConfig,
      password: undefined,
      privateKey: undefined,
      privateKeyPassphrase: undefined,
    };
  }
  if (config?.rdpConfig) config.rdpConfig = { ...config.rdpConfig, password: undefined };
  if (config?.vncConfig) config.vncConfig = { ...config.vncConfig, password: undefined };

  const sshAgent = session.type === "ssh" && session.sshBackgroundModeEnabled && session.sshAgent
    && /^[0-9a-f]{16}$/.test(session.sshAgent.id) ? { ...session.sshAgent } : undefined;
  const tmuxName = session.type === "ssh" && session.sshTmuxPersistenceEnabled && session.sshTmuxSessionName;

  return {
    key,
    title: session.title,
    type: session.type,
    cwd: session.cwd,
    host: session.host,
    config,
    sshBackgroundModeEnabled: session.sshBackgroundModeEnabled && (sshAgent || tmuxName) ? true : undefined,
    sshAgent,
    sshTmux: tmuxName
      ? {
        sessionName: tmuxName,
        attachOnly: session.sshTmuxAttachOnly,
        route: session.connector?.getSshRouteKey?.() || undefined,
      }
      : undefined,
  };
}

function capturePinnedTab(tab: TabWorkspace): SavedPinnedTab {
  const { entries, ...layout } = captureWorkspaceLayout(tab.id);
  const sessions = entries.map(({ key, session }) => {
    if (session.config && !pendingCredentialSaves.has(session.config)) {
      void saveSessionCredential(session)?.catch((error: unknown) => {
        logger.error("FE/pinned-tabs", "Failed to save pinned tab credentials", { error });
      });
    }
    return captureSession(captureSshLogin(session), key);
  });
  return { id: tab.id, title: tab.title, workspace: { ...layout, sessions } };
}

function readPinnedTabs(): SavedPinnedTab[] {
  const raw = appStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  const saved: unknown = JSON.parse(raw);
  if (!Array.isArray(saved)) throw new Error("Invalid pinned tabs data");
  return saved.filter((entry): entry is SavedPinnedTab => (
    typeof entry?.id === "string" && typeof entry.title === "string"
    && Array.isArray(entry.workspace?.sessions) && Boolean(entry.workspace.rootNode)
  ));
}

function sessionConfigChanged(session: TerminalSession, previous: TerminalSession): boolean {
  return session !== previous && (session.id !== previous.id || session.title !== previous.title || session.config !== previous.config
    || session.cwd !== previous.cwd || session.host !== previous.host
    || session.sshBackgroundModeEnabled !== previous.sshBackgroundModeEnabled
    || session.sshAgent !== previous.sshAgent
    || session.sshTmuxPersistenceEnabled !== previous.sshTmuxPersistenceEnabled
    || session.sshTmuxSessionName !== previous.sshTmuxSessionName
    || session.sshTmuxAttachOnly !== previous.sshTmuxAttachOnly
    || (session.type === "ssh" && session.connectionStatus.phase === "connected"
      && previous.connectionStatus.phase !== "connected"));
}

export function managePinnedTabs() {
  let saved: SavedPinnedTab[] = [];
  try {
    saved = readPinnedTabs();
  } catch (error) {
    logger.error("FE/pinned-tabs", "Failed to read pinned tabs", { error });
    toast.error(tCurrent("无法读取固定标签页。"));
  }

  const pendingRestore = new Map(saved.map((tab) => [tab.id, tab]));
  let serialized = JSON.stringify(saved);
  let restored = false;
  let saveQueued = false;
  let disposed = false;
  let saveFailed = false;

  const scheduleSave = () => {
    if (saveQueued) return;
    saveQueued = true;
    queueMicrotask(() => {
      saveQueued = false;
      if (disposed) return;

      const previous = new Map(saved.map((tab) => [tab.id, tab]));
      const next = [...pendingRestore.values()];
      for (const tab of useTabsStore.getState().tabs) {
        if (!tab.pinned || pendingRestore.has(tab.id)) continue;
        try {
          next.push(capturePinnedTab(tab));
        } catch (error) {
          const prior = previous.get(tab.id);
          if (prior) next.push(prior);
          else logger.error("FE/pinned-tabs", "Failed to capture pinned tab", { error });
        }
      }

      const value = JSON.stringify(next);
      if (value === serialized) return;
      try {
        appStorage.setItem(STORAGE_KEY, value);
        saved = next;
        serialized = value;
        saveFailed = false;
      } catch (error) {
        logger.error("FE/pinned-tabs", "Failed to save pinned tabs", { error });
        if (!saveFailed) toast.error(tCurrent("无法保存固定标签页。"));
        saveFailed = true;
      }
    });
  };

  const restore = () => {
    if (restored || useCredentialsStore.getState().status !== "unlocked") return;
    restored = true;
    if (!pendingRestore.size) return;

    const { activeTabId, setActiveTabId } = useTabsStore.getState();
    let firstRestoredId: string | null = null;
    for (const tab of pendingRestore.values()) {
      try {
        if (!useTabsStore.getState().tabs.some((item) => item.id === tab.id)) {
          launchWorkspaceTemplate(tab.title, tab.workspace, { id: tab.id, pinned: true });
        }
        firstRestoredId ??= tab.id;
        pendingRestore.delete(tab.id);
      } catch (error) {
        logger.error("FE/pinned-tabs", "Failed to reopen pinned tab", { error });
        toast.error(tCurrent("无法恢复固定标签页：{name}", { name: tab.title }));
      }
    }

    const tabId = activeTabId ?? firstRestoredId;
    if (tabId) {
      setActiveTabId(tabId);
      const panes = usePanesStore.getState();
      const paneId = panes.getWorkspace(tabId).focusedPaneId;
      if (paneId) panes.focusPane(paneId);
    }
  };

  const unsubscribeTabs = useTabsStore.subscribe((state, previous) => {
    if (state.tabs !== previous.tabs || (state.sessions !== previous.sessions && state.tabs.some((tab) => tab.pinned)
      && (state.sessions.length !== previous.sessions.length
        || state.sessions.some((session, index) => sessionConfigChanged(session, previous.sessions[index]))))) {
      scheduleSave();
    }
  });
  const unsubscribePanes = usePanesStore.subscribe((state, previous) => {
    if ((state.workspaces !== previous.workspaces || state.paneFontSizeOverrides !== previous.paneFontSizeOverrides)
      && useTabsStore.getState().tabs.some((tab) => tab.pinned)) {
      scheduleSave();
    }
  });
  const unsubscribeCredentials = useCredentialsStore.subscribe((state, previous) => {
    if (state.status !== previous.status) restore();
  });
  restore();

  return () => {
    disposed = true;
    unsubscribeTabs();
    unsubscribePanes();
    unsubscribeCredentials();
  };
}
