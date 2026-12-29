import { launchWorkspaceWithSession } from '@/lib/session-launch';
import { getFocusedSession, usePanesStore } from '@/store/panes';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { useTabsStore } from '@/store/tabs';
import type { SSHConfig } from '@/types/terminal';
import { PrototypeTerminalConnector } from '../ConnectorFactory';

export const scenes = ['SC-01', 'SC-02', 'SC-03', 'SC-04'] as const;
export type Scene = typeof scenes[number];
export const fileHosts = ['web.demo', 'database.demo'] as const;
const launched = new Map<Scene, string>();

export type ActiveScene = {
  scene: Scene;
  host: string;
  sessionId?: string;
  panelId?: string;
};

function config(host: string): SSHConfig {
  return { host, username: 'demo', port: 22, authType: 'password' };
}

export function focusSession(id: string) {
  const tabs = useTabsStore.getState();
  const panes = usePanesStore.getState();
  const tab = tabs.tabs.find(({ id: tabId }) => panes.getAllLeaves(tabId).some(leaf => leaf.sessionId === id));
  const paneId = panes.getPaneIdBySession(id);
  if (!tab || !paneId) return false;
  tabs.setActiveTabId(tab.id);
  panes.focusPane(paneId);
  return true;
}

// Re-read live targets at dispatch. A menu selection can outlive the connection.
export function runScene(scene: Scene, targetId: string, fileHost: string): ActiveScene | null {
  const { sessions } = useTabsStore.getState();
  if (scene === 'SC-03') {
    const target = sessions.find(session => session.id === targetId && session.type === 'ssh');
    if (!target || target.connectionStatus.phase !== 'connected' ||
        !(target.connector instanceof PrototypeTerminalConnector) ||
        !focusSession(target.id) || !target.connector.interrupt()) return null;
    return { scene, host: target.host || target.title, sessionId: target.id };
  }
  if (scene === 'SC-04') {
    const panel = useSftpPanelStore.getState();
    if (panel.transferActive || !fileHosts.some(host => host === fileHost)) return null;
    const panelId = 'prototype-sftp-' + fileHost;
    panel.openPanel({
      targetNode: {
        type: 'ssh', id: panelId, name: fileHost,
        parentId: 'root-folder', order: 0, config: config(fileHost),
      },
      mode: 'upload',
    });
    return { scene, host: fileHost, panelId };
  }

  if (scene !== 'SC-01' && scene !== 'SC-02') return null;
  const host = scene === 'SC-01' ? 'web.demo' : 'auth-failed.demo';
  const existing = sessions.find(session => session.id === launched.get(scene) && session.host === host);
  if (existing && focusSession(existing.id)) {
    if (existing.connectionStatus.phase === 'failed') {
      useTabsStore.getState().reconnectSession(existing.id);
    }
    return { scene, host, sessionId: existing.id };
  }

  // Never replace a local terminal just to display a scenario.
  launchWorkspaceWithSession({
    title: host, type: 'ssh', host, config: { host, port: 22, sshConfig: config(host) },
  }, false);
  const opened = getFocusedSession();
  if (opened?.host !== host) return null;
  launched.set(scene, opened.id);
  return { scene, host, sessionId: opened.id };
}
