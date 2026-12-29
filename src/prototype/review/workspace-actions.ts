import { useNotificationsStore } from '@/store/notifications';
import { getSftpPanelSide } from '@/config/default-slot-config';
import { launchWorkspaceWithSession, type NewTerminalSession } from '@/lib/session-launch';
import { launchWorkspaceTemplate } from '@/lib/workspace-template';
import { getFocusedSession, usePanesStore } from '@/store/panes';
import { useSettingsStore } from '@/store/settings';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { useSlotConfigStore } from '@/store/slot-config';
import { useSshProfilesStore } from '@/store/ssh-profiles';
import { useTabsStore } from '@/store/tabs';
import { focusSession } from './scenes';

export function showTree() {
  const slots = useSlotConfigStore.getState();
  const side = (['left', 'right'] as const).find(key => slots.currentConfig[key].modules.includes('SessionModule'));
  if (!side) return false;
  useSettingsStore.getState().setSettings({ viewMode: 'normal' });
  if (getSftpPanelSide(slots.currentConfig) === side) useSftpPanelStore.getState().setVisibility('inactive');
  slots.setActiveAndExpand(side, 'SessionModule');
  const profiles = useSshProfilesStore.getState();
  const root = profiles.nodes.find(node => node.isRoot);
  if (root && !root.isExpanded) profiles.toggleFolder(root.id);
  return true;
}

function ssh(host: string): NewTerminalSession {
  return {
    title: host, type: 'ssh', host,
    config: { host, port: 22, sshConfig: { host, port: 22, username: 'demo', authType: 'password' } },
  };
}
const local: NewTerminalSession = { title: 'Prototype Shell', type: 'local', config: { shell: 'prototype' } };
let splitTab: string | undefined;
const shells = new Map<string, string>();

export function openSplit() {
  const tabs = useTabsStore.getState();
  const panes = usePanesStore.getState();
  if (splitTab && tabs.tabs.some(tab => tab.id === splitTab) && panes.getAllLeaves(splitTab).length) {
    tabs.setActiveTabId(splitTab);
  } else {
    splitTab = launchWorkspaceTemplate('web.demo + database.demo', {
      sessions: [
        { key: 'web', ...ssh('web.demo') }, { key: 'db', ...ssh('database.demo') }, { key: 'local', ...local },
      ],
      focusedSessionKey: 'web',
      rootNode: { type: 'split', direction: 'horizontal', ratio: 0.53, children: [
        { type: 'leaf', sessionKey: 'web' },
        { type: 'split', direction: 'vertical', ratio: 0.5, children: [
          { type: 'leaf', sessionKey: 'db' }, { type: 'leaf', sessionKey: 'local' },
        ] },
      ] },
    }).tabId;
  }
  return getFocusedSession()?.id;
}

export function openShell(type: 'local' | 'ssh') {
  const previous = shells.get(type);
  if (previous && focusSession(previous)) return previous;
  launchWorkspaceWithSession(type === 'local' ? local : ssh('web.demo'), false);
  const id = getFocusedSession()?.id;
  if (id) shells.set(type, id);
  return id;
}

const samples = [
  ['info', '工作区已打开', 'Workspace opened'],
  ['success', '报告已生成', 'Report ready'],
  ['warning', '主机响应缓慢', 'Host responding slowly'],
  ['error', '连接已中断', 'Connection interrupted'],
] as const;

export function showNotifications(lang: 0 | 1) {
  const store = useNotificationsStore.getState();
  for (const [type, zh, en] of samples) {
    const id = 'prototype-sample-' + type;
    const item = { type, title: lang === 0 ? '示例 · ' + zh : 'Sample · ' + en, read: false, createdAt: Date.now() };
    if (store.notifications.some(note => note.id === id)) store.updateNotification(id, item);
    else store.addNotification({ ...item, id, source: 'system' });
  }
}
