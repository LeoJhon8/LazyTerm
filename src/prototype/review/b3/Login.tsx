import { useState } from 'react';
import { create } from 'zustand';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { toast } from '@/components/ui/toast';
import { getCurrentLocale } from '@/i18n';
import { launchWorkspaceWithSession } from '@/lib/session-launch';
import { emitQuickConnect } from '@/lib/quick-connect-event';
import { directJump } from '@/lib/ssh-proxy';
import { getSshRouteKey } from '@/services/connection/sshLogin';
import { classifyConnectionFailure, createConnectionFailure } from '@/services/connection/connectionErrors';
import { saveProxyChoice, useAppProxyStore } from '@/store/app-proxy';
import { useCredentialsStore } from '@/store/credentials';
import { getFocusedSession } from '@/store/panes';
import { useSettingsStore } from '@/store/settings';
import { useTabsStore } from '@/store/tabs';
import { focusSession } from '../scenes';
import { useSettingsDialogStore } from '@/store/settings-dialog';
import { useSshProfilesStore } from '@/store/ssh-profiles';
import { requestSshPassword, type SshLoginChoice } from '@/store/ssh-password-prompt';
import type { SSHConfig } from '@/types/terminal';
import { Choice, type Start, useLabel } from './controls';

const useTrust = create(() => ({ pin: '', remote: 'A', writeError: false, result: '' }));
const useRoute = create(() => ({ id: '', fault: 'ok' }));
const launched = new Map<string, string>();
const faults = new Map<string, string>();

function valid(choice: SshLoginChoice) {
  const auth = 'credentialId' in choice ? useCredentialsStore.getState().getCredential(choice.credentialId) : choice;
  if (!auth) return false;
  if ('password' in auth && auth.password === 'demo') return true;
  return 'privateKeyPassphrase' in auth && auth.privateKeyPassphrase === 'demo' &&
    (auth.privateKeyPath === 'demo.key' || auth.privateKey?.trim() === 'DEMO-KEY');
}

export async function authorize(config: SSHConfig, signal: AbortSignal) {
  const { host, proxyId } = config;
  if (proxyId !== undefined) {
    const { nodes, proxies } = useSshProfilesStore.getState();
    const proxy = proxies.find(p => p.id === proxyId);
    const route = getSshRouteKey(proxyId);
    const failure = (key: string) => classifyConnectionFailure('ssh', 'SSH_PROXY_' + key);
    if (!route || !proxy) return failure('INVALID');
    const fault = host === 'intranet.demo' ? faults.get(proxyId) ?? 'ok' : 'ok';
    if (proxy.kind === 'jump') {
      const jump = directJump(nodes.find(n => n.id === proxy.profileId));
      if (!jump || (jump.host === host && jump.port === config.port)) return failure('INVALID');
      if (fault === 'TRUST') return failure('TRUST');
      if (!jump.password && !jump.credentialId && jump.authType === 'password') {
        const answer = await requestSshPassword(jump, signal, true);
        if (!answer) return 'cancel' as const;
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
  }
  else useTrust.setState({ pin: remote, result: pin ? 'updated' : 'first' });
  const answer = await requestSshPassword(config, signal);
  if (!answer) return 'cancel' as const;
  if (!valid(answer)) return createConnectionFailure('AUTH_REJECTED', 'Demo login rejected', 'authentication');
}

function open(start: Start, host: string, proxyId?: string) {
  const key = proxyId ?? host;
  const tabs = useTabsStore.getState();
  const previous = tabs.sessions.find(s => s.id === launched.get(key) && s.host === host);
  if (previous && focusSession(previous.id)) {
    if (['connected', 'failed', 'disconnected'].includes(previous.connectionStatus.phase)) {
      tabs.reconnectSession(previous.id);
    }
    return start(undefined, previous.id);
  }
  launchWorkspaceWithSession({ type: 'ssh', title: host, host, config: { host, port: 22,
    sshConfig: { host, port: 22, username: 'demo', authType: 'password', proxyId } } }, false);
  const sessionId = getFocusedSession()?.id;
  if (sessionId) launched.set(key, sessionId);
  start(undefined, sessionId);
}

export function Login({ start }: {start: Start}) {
  const l = useLabel();
  const { pin, remote, writeError, result } = useTrust();
  const auto = useSettingsStore(s => s.autoUpdateChangedSshHostKeys);
  const messages: Record<string, string> = {
    first: l('首次信任，已记录', 'First key recorded'), updated: l('密钥已更新', 'Key replaced'),
    warning: l('首次记录失败，允许本次登录', 'First write failed, login allowed'),
    reject: l('密钥变化，已拒绝', 'Key changed, rejected'), match: l('已匹配', 'Key matched'),
  };
  return <>
    <p>{l('密码 demo，或用示例私钥 DEMO-KEY 和口令 demo。取消后可手动重连。切换密钥后再次登录会重连原场景标签。', 'Use password demo or key DEMO-KEY with passphrase demo. Cancel and retry manually. A new login reconnects the scenario tab.')}</p>
    <div className="rounded-md bg-muted/40 p-3" role="status">
      <code>demo@login.demo · {l('记录', 'Saved')} {pin || '—'}</code>
      <p className="mt-1 text-xs">{messages[result] || l('还没有信任记录', 'No key recorded')}</p>
    </div>
    <Choice label={l('主机密钥', 'Host key')} options={[['A','A'],['B','B']]} value={remote} change={remote => useTrust.setState({ remote })} />
    <label className="flex items-center justify-between">{l('模拟记录写入失败', 'Simulate failed key write')}
      <Switch checked={writeError} onCheckedChange={writeError => useTrust.setState({ writeError })} /></label>
    <label className="flex items-center justify-between">{l('自动更新变化的主机密钥（原型设置）', 'Auto-update changed keys (prototype)')}
      <Switch checked={auto} onCheckedChange={value => useSettingsStore.getState().setSettings({ autoUpdateChangedSshHostKeys: value })} /></label>
    <div className="flex gap-2">
      <Button size="sm" onClick={() => open(start, 'login.demo')}>{l('登录', 'Log in')}</Button>
      <Button variant="outline" size="sm" disabled={!pin && !result} onClick={() => useTrust.setState({ pin: '', result: '' })}>{l('忘记样例密钥', 'Forget sample key')}</Button>
    </div>
  </>;
}

export function Routes({ start }: {start: Start}) {
  const l = useLabel();
  const proxies = useSshProfilesStore(s => s.proxies);
  const route = useRoute();
  const app = useAppProxyStore();
  const [scope, setScope] = useState<'default' | 'updates' | 'ai'>('default');
  const id = route.id || proxies[0]?.id || 'missing';
  const selected = proxies.find(p => p.id === id);
  const known = proxies.filter(p => p.kind !== 'jump').map((p): [string,string] => ['proxy:' + p.id, p.name]);
  return <>
    <p>{l('连接 intranet.demo。跳板密码 demo，目标预置登录。失败保留路径。再次连接会重连该代理对应的场景标签。', 'Connect to intranet.demo. Jump password is demo. Target login is preset. Retry reconnects the same proxy tab without fallback.')}</p>
    <Choice label="SSH" value={id} change={id => useRoute.setState({ id, fault: faults.get(id) ?? 'ok' })}
      options={[...proxies.map((p): [string,string] => [p.id, p.name]), [selected ? 'missing' : id, l('失效引用', 'Missing reference')]]} />
    <Choice label={l('连接结果', 'Outcome')} value={route.fault} change={fault => useRoute.setState({ fault })}
      options={[[ 'ok', l('正常', 'Healthy') ], ['AUTH', l('代理认证失败', 'Authentication failed')], ['FORWARD', l('拒绝转发', 'Forwarding denied')],
        ...selected?.kind === 'jump' ? [['TRUST', l('跳板身份变化', 'Jump key changed')] as [string,string]] : []]} />
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => { useRoute.setState({ id }); faults.set(id, route.fault); open(start, 'intranet.demo', id); }}>{l('连接', 'Connect')}</Button>
      <Button size="sm" variant="outline" onClick={() => start(() => useSettingsDialogStore.getState().openSettings('proxies'))}>{l('管理代理', 'Manage proxies')}</Button>
      <Button size="sm" variant="outline" onClick={() => start(() => emitQuickConnect('ssh'))}>{l('快速连接', 'Quick connect')}</Button>
    </div>
    <p className="border-t pt-3 text-xs text-muted-foreground">{l('应用代理独立保存，仅演示选择，不发起请求。', 'App proxy choices are independent. No requests are made.')}</p>
    <Choice label={l('用途', 'Scope')} value={scope} change={s => setScope(s as typeof scope)}
      options={[[ 'default',l('应用默认','App default') ],['updates',l('更新','Updates')],['ai','AI']]} />
    <Choice label={l('应用代理','App proxy')} value={app[scope]} change={value => saveProxyChoice(scope, value)}
      options={[scope === 'default' ? ['system',l('系统','System')] : ['inherit',l('继承','Inherit')], ['direct',l('直连','Direct')], ...known,
        ...app[scope].startsWith('proxy:') && !known.some(([key]) => key === app[scope]) ? [[app[scope], l('代理失效','Missing proxy')] as [string,string]] : []]} />
  </>;
}
