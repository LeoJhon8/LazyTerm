import { launchWorkspaceWithSession, type NewTerminalSession } from '@/lib/session-launch';
import { getFocusedSession } from '@/store/panes';
import { useSshProfilesStore } from '@/store/ssh-profiles';
import { useTabsStore } from '@/store/tabs';
import type { SerialConfig, SessionConnector } from '@/types/terminal';
import { PrototypeTerminalConnector } from '../../ConnectorFactory';
import { focusSession } from '../scenes';
import { openShell } from '../workspace-actions';
import { SimulatedConnection } from '../../remote/connection';

const office = {
  rdp: { host: 'office.demo', port: 3389, username: 'demo', backend: 'freerdp' as const },
  vnc: { host: 'studio.demo', port: 5900 },
  telnet: { host: 'router.demo', port: 23 },
  serial: { port: 'COM3', baudRate: 115200, dataBits: 8, stopBits: 1, parity: 'None', flowControl: 'None' } satisfies SerialConfig,
};
export type Protocol = keyof typeof office;
const opened = new Map<string, string>();

function sample(type: Protocol, failure: boolean): NewTerminalSession {
  if (type === 'serial') {
    const port = failure ? 'COM9' : office.serial.port;
    return { title: port, type, host: port, config: { serialConfig: { ...office.serial, port } } };
  }
  const host = failure ? 'reject.demo' : office[type].host;
  const port = office[type].port;
  const config = type === 'rdp' ? { rdpConfig: { ...office.rdp, host } }
    : type === 'vnc' ? { vncConfig: { host, port } } : { telnetConfig: { host, port } };
  return { title: type.toUpperCase() + ' · ' + host, type, host, config: { ...config, host, port } };
}

export function openSample(type: Protocol, failure = false) {
  const key = type + (failure ? '-failure' : '');
  const tabs = useTabsStore.getState();
  const previous = tabs.sessions.find(item => item.id === opened.get(key) && item.type === type);
  if (previous && focusSession(previous.id)) {
    const status = previous.connectionStatus;
    if (!status.retryPending && (status.phase === 'failed' || status.phase === 'disconnected')) {
      tabs.reconnectSession(previous.id);
    }
    return previous.id;
  }
  launchWorkspaceWithSession(sample(type, failure), false);
  const session = getFocusedSession();
  if (session?.type !== type) throw new Error('Prototype · session unavailable');
  opened.set(key, session.id);
  return session.id;
}

export function interrupt(id: string, selected: SessionConnector | undefined) {
  const target = useTabsStore.getState().sessions.find(item => item.id === id);
  const connector = target?.connector;
  return target?.connectionStatus.phase === 'connected' &&
    connector === selected && (connector instanceof SimulatedConnection || connector instanceof PrototypeTerminalConnector) &&
    connector.isConnected && focusSession(id) && connector.interrupt();
}

export function openOffice() {
  const profiles = useSshProfilesStore.getState();
  for (const protocol of Object.keys(office) as Protocol[]) {
    profiles.addProfile(protocol, office[protocol], 'root-folder');
  }
  openShell('ssh');
  openSample('vnc');
  openSample('rdp');
}
