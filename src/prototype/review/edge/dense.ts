import { create } from 'zustand';
import { getCurrentLocale } from '@/i18n';
import { launchWorkspaceWithSession } from '@/lib/session-launch';
import { launchWorkspaceTemplate } from '@/lib/workspace-template';
import { useNotificationsStore } from '@/store/notifications';
import { getFocusedSession } from '@/store/panes';
import { useSshProfilesStore, type SessionNode } from '@/store/ssh-profiles';
import { useTabsStore } from '@/store/tabs';
import { PrototypeTerminalConnector } from '../../ConnectorFactory';
import { focusSession } from '../scenes';
import { showTree } from '../workspace-actions';

const zones = ['north', 'central', 'south'];
const services = ['gateway', 'worker', 'metrics', 'database'];
const number = (index: number) => String(index + 1).padStart(2, '0');
const ssh = (host: string) => ({ host, port: 22, username: 'demo', authType: 'password' as const });
const sample = (host: string, title = host) => ({
  title, type: 'ssh' as const, host, config: { host, port: 22, sshConfig: ssh(host) },
});

function seedTree() {
  const { nodes } = useSshProfilesStore.getState();
  const root = nodes.find(node => node.isRoot);
  if (!root) throw new Error('Missing sample root');
  const fleet: SessionNode[] = [];
  zones.forEach((zone, i) => {
    const region = 'fleet-' + zone;
    fleet.push({ id: region, name: zone + ' · edge cluster', type: 'folder',
      order: i + nodes.length, parentId: root.id, isExpanded: i === 0 });
    services.forEach((service, j) => {
      const group = region + '-' + service;
      fleet.push({ id: group, name: service + ' · production replica', type: 'folder',
        order: j, parentId: region, isExpanded: j === 0 });
      for (let k = 0; k < 10; k++) {
        const host = service + '-' + number(k) + '.' + zone + '.demo';
        fleet.push({ id: group + '-' + k, name: number(k) + ' · ' + host + ' · cross-region failover replica',
          type: 'ssh', config: ssh(host), parentId: group, order: k });
      }
    });
  });
  useSshProfilesStore.setState({ nodes: [...nodes, ...fleet] });
}

const targets: string[] = [];
export const useFeed = create(() => ({ id: '', running: false }));
let stop: (() => void) | undefined;
let sequence = 0;

export function pauseLogs() {
  stop?.();
}

export function resumeLogs() {
  const id = useFeed.getState().id;
  const connector = useTabsStore.getState().sessions.find(item => item.id === id)?.connector;
  if (!(connector instanceof PrototypeTerminalConnector) || !focusSession(id)) return false;
  if (stop) return true;
  // Keep the writer bound to this exact connector. A replacement or a
  // closed pane must never receive a line from a previous stream.
  const timer = window.setInterval(() => {
    const current = useTabsStore.getState().sessions.find(item => item.id === id);
    if (current?.connector !== connector || current.connectionStatus.terminal) return pauseLogs();
    if (!connector.isConnected) return;
    const n = ++sequence;
    const warn = n % 9 === 0;
    connector.appendLog(new Date().toISOString().slice(11, 19) + (warn ? ' \x1b[33mWARN' : ' \x1b[36mINFO') +
      '\x1b[0m #' + n + '  /api/health  ' + (warn ? '503' : '200') + '  ' + (n * 17 % 100 + 4) + ' ms');
  }, 480);
  const unsubscribe = connector.onConnectionState(event => {
    if (['disconnected', 'failed', 'closing'].includes(event.phase)) pauseLogs();
  });
  stop = () => {
    window.clearInterval(timer);
    unsubscribe();
    window.removeEventListener('pagehide', pauseLogs);
    stop = undefined;
    useFeed.setState({ running: false });
  };
  window.addEventListener('pagehide', pauseLogs, { once: true });
  useFeed.setState({ running: true });
  return true;
}

export function openLogPanes() {
  const previous = useFeed.getState().id;
  if (previous && focusSession(previous)) return previous;
  pauseLogs();
  const hosts = ['gateway-01.north.demo', 'worker-02.central.demo', 'metrics-03.south.demo'];
  launchWorkspaceTemplate('Live · gateway / worker / metrics', {
    sessions: hosts.map(host => ({ key: host, ...sample(host) })), focusedSessionKey: hosts[0],
    rootNode: { type: 'split', direction: 'horizontal', ratio: 0.54, children: [
      { type: 'leaf', sessionKey: hosts[0] },
      { type: 'split', direction: 'vertical', ratio: 0.5, children: [
        { type: 'leaf', sessionKey: hosts[1] }, { type: 'leaf', sessionKey: hosts[2] },
      ] },
    ] },
  });
  const id = getFocusedSession()?.id;
  if (!id) throw new Error('Unavailable log pane');
  useFeed.setState({ id });
  return id;
}

export function fillNotifications() {
  const zh = getCurrentLocale() === 'zh-CN';
  const sessions = useTabsStore.getState().sessions.filter(s => targets.includes(s.id) || s.id === useFeed.getState().id);
  if (!sessions.length) return false;
  for (let i = 0; i < 32; i++) {
    // Adding a notice at the limit can evict the next item in this batch.
    const store = useNotificationsStore.getState();
    const session = sessions[i % sessions.length];
    const id = 'fleet-notice-' + i;
    const slow = i % 5 === 0;
    const item = {
      title: number(i) + ' · ' + (slow ? (zh ? '响应延迟' : 'Slow response') : (zh ? '状态报告' : 'Status report')),
      message: session.title + ' · ' + (slow ? 480 + i : 12 + i) + ' ms',
      read: false, createdAt: Date.now(),
      target: { type: 'session' as const, sessionId: session.id },
    };
    if (store.notifications.some(note => note.id === id)) store.updateNotification(id, item);
    else store.addNotification({ ...item, id, type: slow ? 'warning' : 'info', source: 'terminal' });
  }
  return true;
}

export function prepareDense() {
  seedTree();
  for (let i = 0; i < 12; i++) {
    const host = services[i % services.length] + '-' + number(i % 10) + '.' + zones[i % zones.length] + '.demo';
    launchWorkspaceWithSession(sample(host, number(i) + ' · ' + host + ' · cross-region failover replica'), false);
    const id = getFocusedSession()?.id;
    if (id) targets.push(id);
  }
  const id = openLogPanes();
  if (!showTree() || !fillNotifications() || !resumeLogs()) {
    throw new Error('Unable to prepare the large fleet workspace');
  }
  return id;
}
