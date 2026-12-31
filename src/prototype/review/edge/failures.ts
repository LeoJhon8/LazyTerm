import { createConnectionFailure } from '@/services/connection/connectionErrors';
import { launchWorkspaceWithSession } from '@/lib/session-launch';
import { useCredentialsStore } from '@/store/credentials';
import { getFocusedSession } from '@/store/panes';
import { useTabsStore } from '@/store/tabs';
import { PrototypeTerminalConnector } from '../../ConnectorFactory';
import { filesFor, HOME } from '../../filesystem';
import { active, cancelTransfer, enqueue, fail, useQueue } from '../../transfers';
import { loadAssistant, showAssistant } from '../remote/assistant';
import { focusSession, runScene } from '../scenes';

const host = 'timeout.demo';
const uploads = HOME + '/uploads';
let targetId: string | undefined;
let loginId: string | undefined;
let batch: string | undefined;
let locking = false;
let generation = 0;

function open(host: string) {
  launchWorkspaceWithSession({ type: 'ssh', title: host, host, config: {
    host, port: 22, sshConfig: { host, port: 22, username: 'demo', authType: 'password' },
  } }, false);
  const session = getFocusedSession();
  if (session?.host !== host || !(session.connector instanceof PrototypeTerminalConnector)) {
    throw new Error('Unavailable SSH sample');
  }
  return session.id;
}

export const sample = () => useTabsStore.getState().sessions.find(s => s.id === targetId && s.host === host);
export const pendingBatch = () => useQueue.getState().rows.find(job => job.id === batch && active(job));
export type Fault = 'timeout' | 'drop' | 'exhaust' | 'restore' | 'assistant';

export function applyFault(action: Fault) {
  const previous = sample();
  if (previous && !focusSession(previous.id)) return;
  if (action === 'timeout') {
    if (!previous) targetId = open(host);
    else if (previous.connectionStatus.terminal) useTabsStore.getState().reconnectSession(previous.id);
    else return;
  }
  const target = sample();
  if (!target || !(target.connector instanceof PrototypeTerminalConnector)) return;
  const connector = target.connector;
  if (action === 'restore') {
    if (!target.connectionStatus.terminal) return;
    useTabsStore.getState().reconnectSession(target.id);
  } else if (action === 'assistant') {
    if (!connector.isConnected) return;
    showAssistant();
  } else {
    if (action !== 'timeout' && !connector.isConnected) return;
    connector.transportFailure = action === 'drop' ? undefined
      : createConnectionFailure('CONNECT_TIMEOUT', 'Simulated timeout · ' + host, 'transport');
    if (action !== 'timeout' && !connector.interrupt()) return;
  }
  return target.id;
}

export async function prepareFailures() {
  await loadAssistant(true);
  const vault = useCredentialsStore.getState();
  await vault.enableMasterPassword('demo');
  await vault.initialize();
  if (useCredentialsStore.getState().status !== 'locked') throw new Error('Sample vault failed to lock');
  filesFor('web.demo').set(uploads + '/sample-upload.txt', { content: 'ENV-07 · existing file\n' });
  if (!runScene('SC-04', '', 'web.demo')) throw new Error('Unavailable transfer panel');
  const interrupted = enqueue('web.demo', 'upload', uploads, []);
  if (!interrupted) throw new Error('Unavailable transfer sample');
  fail(interrupted);
  const id = applyFault('timeout');
  if (!id) throw new Error('Unavailable timeout sample');
  return id;
}

// The shared prompt arbiter decides when each request becomes visible. Leave
// an open assistant, other transfers and unrelated SSH connections untouched.
export async function queueWaits(lock: boolean) {
  if (locking || pendingBatch()) return false;
  const vault = useCredentialsStore.getState();
  if (lock) {
    if (vault.vault?.mode !== 'master' || vault.status !== 'unlocked') return false;
    const request = generation;
    locking = true;
    try {
      await vault.initialize();
    } finally {
      locking = false;
    }
    if (request !== generation) return true;
    if (useCredentialsStore.getState().status !== 'locked') return false;
  }
  const tabs = useTabsStore.getState();
  const login = tabs.sessions.find(s => s.id === loginId && s.host === 'login.demo');
  if (!login) loginId = open('login.demo');
  else {
    if (!focusSession(login.id)) return false;
    if (['failed', 'disconnected', 'connected'].includes(login.connectionStatus.phase)) tabs.reconnectSession(login.id);
  }
  const files = filesFor('web.demo');
  const path = uploads + '/sample-upload.txt';
  if (!files.has(path)) files.set(path, { content: 'ENV-07 · existing file\n' });
  batch = enqueue('web.demo', 'upload', uploads, [])?.id;
  return !!batch;
}

export function releaseFaults() {
  generation++;
  const connector = sample()?.connector;
  if (connector instanceof PrototypeTerminalConnector) connector.transportFailure = undefined;
  const job = pendingBatch();
  if (job) cancelTransfer(job.id);
}
