import { launchWorkspaceTemplate } from '@/lib/workspace-template';
import { useCredentialsStore } from '@/store/credentials';
import { useSshProfilesStore } from '@/store/ssh-profiles';
import { filesFor, HOME } from '../../filesystem';
import type { Environment } from '../workspace';
import { review } from '../runtime';
import { runScene } from '../scenes';
import { Operations } from './Operations';
import { shell } from './Background';
import { authorize } from './Login';
import { Transfers, cancel, resolve, useRevision } from './Transfers';
import { repository } from './Data';

export async function activate(environment: Environment) {
  Object.assign(review, {
    Panel: Operations, authorize, Transfers, cancel, resolve, useRevision, repository, shell,
  } satisfies typeof review);
  if (environment === 'ENV-01') return;
  useSshProfilesStore.setState({ proxies: [
    { id: 'http-demo', name: 'HTTP · edge.demo', kind: 'http', host: 'edge.demo', port: 8080 },
    { id: 'socks-demo', name: 'SOCKS5 · relay.demo', kind: 'socks5', host: 'relay.demo', port: 1080 },
    { id: 'jump-demo', name: 'SSH · database.demo', kind: 'jump', profileId: 'prototype-1' },
  ] });
  const vault = useCredentialsStore.getState();
  await vault.initialize();
  await vault.addCredential({ name: 'Demo · Password', type: 'password', username: 'demo', password: 'demo' });
  await vault.addCredential({ name: 'Demo · SSH', type: 'ssh-key', username: 'demo',
    privateKey: 'DEMO-KEY', privateKeyPassphrase: 'demo' });
  const files = filesFor('web.demo');
  files.set(HOME + '/empty', { content: null });
  for (let i = 1; i <= 80; i++) {
    files.set(HOME + '/logs/service-' + String(i).padStart(2, '0') + '.log', { content: 'Simulated service ' + i + ' ready\n' });
  }
  if (environment !== 'ENV-03') return;
  launchWorkspaceTemplate('web.demo + database.demo', {
    sessions: ['web.demo', 'database.demo'].map(host => ({
      key: host, title: host, type: 'ssh', host, config: { host, port: 22,
        sshConfig: { host, port: 22, username: 'demo', authType: 'password', startupCommand: 'demo-logs' } },
    })),
    focusedSessionKey: 'web.demo',
    rootNode: { type: 'split', direction: 'horizontal', ratio: 0.5, children: [
      { type: 'leaf', sessionKey: 'web.demo' }, { type: 'leaf', sessionKey: 'database.demo' },
    ] },
  });
  runScene('SC-04', '', 'web.demo');
}
