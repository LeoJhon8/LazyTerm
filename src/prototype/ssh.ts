import { create } from 'zustand';
import { toast } from '@/components/ui/toast';
import { getCurrentLocale } from '@/i18n';
import { directJump } from '@/lib/ssh-proxy';
import { getSshRouteKey } from '@/services/connection/sshLogin';
import { classifyConnectionFailure, createConnectionFailure } from '@/services/connection/connectionErrors';
import { useCredentialsStore } from '@/store/credentials';
import { useSettingsStore } from '@/store/settings';
import { useSshProfilesStore } from '@/store/ssh-profiles';
import { requestSshPassword, type SshLoginChoice } from '@/store/ssh-password-prompt';
import type { SSHConfig } from '@/types/terminal';

export const useTrust = create(() => ({ pin: '', remote: 'A', writeError: false, result: '' }));
export const faults = new Map<string, string>();

function valid(choice: SshLoginChoice) {
  const auth = 'credentialId' in choice ? useCredentialsStore.getState().getCredential(choice.credentialId) : choice;
  if (!auth) return false;
  if ('password' in auth && auth.password === 'demo') return true;
  return 'privateKeyPassphrase' in auth && auth.privateKeyPassphrase === 'demo' &&
    (auth.privateKeyPath === 'demo.key' || auth.privateKey?.trim() === 'DEMO-KEY');
}

export async function authorize(config: SSHConfig, route: string | null, signal: AbortSignal) {
  const { host, proxyId } = config;
  if (proxyId !== undefined) {
    const { nodes, proxies } = useSshProfilesStore.getState();
    const proxy = proxies.find(p => p.id === proxyId);
    const failure = (key: string) => classifyConnectionFailure('ssh', 'SSH_PROXY_' + key);
    if (!route || !proxy) return failure('INVALID');
    if (getSshRouteKey(proxyId) !== route) return failure('ROUTE_CHANGED');
    const fault = host === 'intranet.demo' ? faults.get(proxyId) ?? 'ok' : 'ok';
    if (proxy.kind === 'jump') {
      const jump = directJump(nodes.find(n => n.id === proxy.profileId));
      if (!jump || (jump.host.trim().toLowerCase() === host.trim().toLowerCase() && jump.port === config.port)) {
        return failure('INVALID');
      }
      if (fault === 'TRUST') return failure('TRUST');
      if (jump.credentialId) {
        const vault = useCredentialsStore.getState();
        const credential = vault.getCredential(jump.credentialId);
        if (vault.status !== 'unlocked' || !credential || credential.type === 'api-key') return failure('CREDENTIAL');
      } else if (!jump.password && jump.authType === 'password') {
        const answer = await requestSshPassword(jump, signal, true);
        if (!answer || signal.aborted) return 'cancel' as const;
        if (!valid(answer)) return failure('AUTH');
      }
    }
    if (getSshRouteKey(proxyId) !== route) return failure('ROUTE_CHANGED');
    if (fault !== 'ok') return failure(fault);
  }
  if (host !== 'login.demo') return;
  const { pin, remote, writeError } = useTrust.getState();
  if (pin && pin !== remote && (!useSettingsStore.getState().autoUpdateChangedSshHostKeys || writeError)) {
    useTrust.setState({ result: 'reject' });
    return createConnectionFailure('HOST_KEY_CHANGED', 'login.demo · ' + pin + ' → ' + remote, 'security');
  }
  if (pin === remote) useTrust.setState({ result: 'match' });
  else if (writeError) {
    useTrust.setState({ result: 'warning' });
    toast.info(getCurrentLocale() === 'zh-CN' ? '首次密钥记录失败，允许本次登录。' : 'Failed to save first key. Login allowed.');
  } else useTrust.setState({ pin: remote, result: pin ? 'updated' : 'first' });
  const answer = await requestSshPassword(config, signal);
  if (!answer || signal.aborted) return 'cancel' as const;
  if (proxyId && getSshRouteKey(proxyId) !== route) return classifyConnectionFailure('ssh', 'SSH_PROXY_ROUTE_CHANGED');
  if (!valid(answer)) return createConnectionFailure('AUTH_REJECTED', 'Demo login rejected', 'authentication');
}
