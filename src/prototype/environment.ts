import { launchWorkspaceTemplate } from '@/lib/workspace-template';
import { useCredentialsStore } from '@/store/credentials';
import { useSshProfilesStore } from '@/store/ssh-profiles';
import type { Environment } from './review/workspace';
import { openOffice } from './review/remote/sessions';
import { loadAssistant, showAssistant } from './review/remote/assistant';
import { runScene } from './review/scenes';

export async function prepareEnvironment(environment: Exclude<Environment, 'ENV-01'>) {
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
  if (environment === 'ENV-04') {
    openOffice();
    return;
  }
  if (environment === 'ENV-05') return (await import('./review/edge/dense')).prepareDense();
  if (environment === 'ENV-07') return (await import('./review/edge/failures')).prepareFailures();
  if (environment !== 'ENV-03' && environment !== 'ENV-06') return;
  const operations = environment === 'ENV-03';
  if (!operations) await loadAssistant(true);
  launchWorkspaceTemplate('web.demo + database.demo', {
    sessions: ['web.demo', 'database.demo'].map(host => ({
      key: host, title: host, type: 'ssh', host, config: { host, port: 22,
        sshConfig: { host, port: 22, username: 'demo', authType: 'password', startupCommand: operations ? 'demo-logs' : undefined } },
    })),
    focusedSessionKey: 'web.demo',
    rootNode: { type: 'split', direction: 'horizontal', ratio: 0.5, children: [
      { type: 'leaf', sessionKey: 'web.demo' }, { type: 'leaf', sessionKey: 'database.demo' },
    ] },
  });
  if (operations) runScene('SC-04', '', 'web.demo');
  else showAssistant();
}
