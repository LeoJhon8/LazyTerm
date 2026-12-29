import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { launchWorkspaceWithSession } from '@/lib/session-launch';
import { getFocusedSession } from '@/store/panes';
import { useTabsStore } from '@/store/tabs';
import { PrototypeTerminalConnector } from '../../ConnectorFactory';
import { HOME } from '../../filesystem';
import { focusSession } from '../scenes';
import type { ShellState } from '../runtime';
import { Choice, Confirm, type Start, useLabel } from './controls';

interface Task extends ShellState {
  id: number;
  kind: string;
  name: string;
  sessionId?: string;
}
const host = 'web.demo';
let serial = 0;
const useTasks = create(() => ({
  kind: 'Agent', tasks: [] as Task[], version: '', failed: '', tmux: true,
}));
export function shell(sessionId: string) {
  return useTasks.getState().tasks.find(task => task.sessionId === sessionId);
}

function detach(id: number, end: boolean) {
  const { tasks } = useTasks.getState();
  const task = tasks.find(t => t.id === id);
  if (!task) return;
  const session = useTabsStore.getState().sessions.find(s => s.id === task.sessionId);
  // Retain the tab binding while detached so manual reconnect and Resume
  // both restore the same shell. Closing the tab releases only its view.
  if (end) useTasks.setState({ tasks: tasks.filter(t => t !== task) });
  if (session?.connector instanceof PrototypeTerminalConnector) {
    session.connector.detach(!end ? 'agent-detached' : task.kind === 'Agent' ? 'agent-ended' : 'tmux-ended');
  }
}

function attach(task: Task, start: Start) {
  if (task.sessionId && focusSession(task.sessionId)) {
    const { sessions, reconnectSession } = useTabsStore.getState();
    const phase = sessions.find(s => s.id === task.sessionId)?.connectionStatus.phase;
    if (phase === 'disconnected' || phase === 'failed') reconnectSession(task.sessionId);
    return start(undefined, task.sessionId);
  }
  launchWorkspaceWithSession({ type: 'ssh', title: task.kind + ' · ' + task.name + ' #' + task.id, host,
    config: { host, port: 22, sshConfig: { host, port: 22, username: 'demo', authType: 'password' } } }, false);
  const sessionId = getFocusedSession()?.id;
  useTasks.setState(s => ({ tasks: s.tasks.map(t => t === task ? { ...t, sessionId } : t) }));
  start(undefined, sessionId);
}

export function Background({ start }: {start: Start}) {
  const l = useLabel();
  const { tasks, kind, version, tmux, failed } = useTasks();
  const sessions = useTabsStore(s => s.sessions);
  const [draft, edit] = useState('worker');
  const [pending, ask] = useState<Task | 'install'>();
  const [operation, setOperation] = useState<'install' | 'detect'>();
  useEffect(() => {
    if (!operation) return;
    const timer = window.setTimeout(() => {
      if (operation === 'install') useTasks.setState({ version: '0.1.0' });
      else if (failed === kind) useTasks.setState({ failed: '' });
      setOperation(undefined);
    }, operation === 'install' ? 1700 : 700);
    return () => window.clearTimeout(timer);
  }, [operation, failed, kind]);
  const agent = kind === 'Agent';
  const available = (k: string) => k !== failed && (k === 'Agent' ? !!version : tmux);
  const name = draft.trim();
  const valid = /^[a-zA-Z0-9_-]{1,128}$/.test(name);
  const duplicate = tasks.some(t => t.kind === kind && t.name === name);
  const enabled = available(kind) && valid && !duplicate;
  const add = (enter: boolean) => {
    if (!enabled) return;
    const id = ++serial;
    const task: Task = { id, kind, name, started: Date.now(), cwd: HOME, history: [],
      detach: end => detach(id, end) };
    useTasks.setState({ tasks: [...tasks, task] });
    if (enter) attach(task, start);
  };
  if (operation) return <>
    <p role="status">{operation === 'install' ? l('正在模拟安装和核验 Agent 0.1.0…','Simulating installation and verification of Agent 0.1.0…')
      : l('正在检测 ','Detecting ') + kind + '…'}</p>
    <p className="text-xs text-muted-foreground">{l('离开此页会取消当前操作。','Leaving this page cancels the operation.')}</p>
    <Button variant="outline" size="sm" className="self-start" onClick={() => setOperation(undefined)}>{l('取消','Cancel')}</Button>
  </>;
  if (pending) return <Confirm danger={pending !== 'install'} cancel={() => ask(undefined)}
    message={pending === 'install'
      ? l('在 demo@web.demo 模拟安装 Agent 0.1.0？Linux x86_64 · ~/.local/bin/lazyterm-agent · 样例校验值 A01。会替换同名文件，保留正在运行的任务。', 'Simulate Agent 0.1.0 installation on demo@web.demo? Linux x86_64 · ~/.local/bin/lazyterm-agent · sample checksum A01. Replaces the file and preserves running tasks.')
      : pending.kind + ' · ' + pending.name + ' #' + pending.id + l(' 将被结束，已附着的终端会断开。', ' will end and disconnect its terminal.')}
    confirm={() => {
      if (pending === 'install') setOperation('install');
      else detach(pending.id, true);
      ask(undefined);
    }} />;
  return <>
    <p className="text-muted-foreground">{l('模拟 demo@web.demo。树中新建留在后台，标签新建会打开终端。试试 cd logs，分离后恢复并执行 pwd。', 'Simulated demo@web.demo. Tree creation stays detached. Tab creation opens a terminal. Run cd logs, detach, resume and run pwd.')}</p>
    <Choice label={l('实现','Provider')} value={kind} options={[[ 'Agent','Agent' ],['tmux','tmux']]}
      change={kind => useTasks.setState({ kind })} />
    <Choice label={l('检测场景', 'Detection')} value={failed === kind ? 'error' : agent ? version || 'missing' : tmux ? 'ready' : 'missing'}
      options={[[ 'missing',l('未安装','Not installed') ],['error',l('检测失败','Detection failed')],
        ...agent ? [['0.0.9','Agent 0.0.9'],['0.1.0','Agent 0.1.0']] as [string,string][] : [['ready','tmux 3.4']] as [string,string][]]}
      change={value => useTasks.setState(value === 'error' ? { failed: kind } :
        { failed: failed === kind ? '' : failed, ...agent ? { version: value === 'missing' ? '' : value } : { tmux: value === 'ready' } })} />
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => setOperation('detect')}>
        {failed === kind ? l('重新检测','Retry detection') : l('检测','Detect')} {kind}</Button>
      {agent && failed !== 'Agent' && <Button size="sm" variant="outline" onClick={() => ask('install')}>
        {version ? l('替换为','Replace with') : l('安装','Install')} Agent 0.1.0…</Button>}
    </div>
    <div className="flex flex-wrap items-center gap-2">
      <Input className="min-w-24 flex-1" aria-label={l('会话名','Session name')} value={draft} onChange={e => edit(e.target.value)} />
      <Button size="sm" variant="outline" disabled={!enabled} onClick={() => add(false)}>{l('树中新建','From tree')}</Button>
      <Button size="sm" disabled={!enabled} onClick={() => add(true)}>{l('标签新建','From tab')}</Button>
    </div>
    {(!valid || duplicate) && <p role="alert" className="text-xs text-error-foreground">{duplicate
      ? l('同一实现已有此名称，可直接恢复。','Name in use by this provider. Resume it below.')
      : l('请输入 1–128 位字母、数字、连字符或下划线。','Use 1–128 letters, digits, hyphens or underscores.')}</p>}
    {['Agent','tmux'].map(k => {
      const rows = tasks.filter(t => t.kind === k);
      return <section className="space-y-2 border-t pt-2" key={k}>
        <div className="flex items-center gap-2 text-xs">
          <strong>{k}</strong>
          <span role="status" className={failed === k ? 'text-error-foreground' : 'text-muted-foreground'}>
            {failed === k ? l('检测失败，列表不可用','Detection failed, list unavailable') : !available(k) ? l('未安装','Not installed')
              : (k === 'Agent' ? version : '3.4') + ' · ' + (rows.length || l('暂无会话','No sessions'))}
          </span>
          {failed === k && kind !== k && <Button variant="outline" size="sm" onClick={() => {
            useTasks.setState({ kind: k });
            setOperation('detect');
          }}>{l('重试','Retry')}</Button>}
        </div>
        {available(k) && rows.map(task => {
          const session = sessions.find(s => s.id === task.sessionId);
          const attached = session?.connectionStatus.phase === 'connected';
          return <div className="flex items-center gap-1" key={task.id}>
            <span className="min-w-0 flex-1 truncate" title={task.name}>#{task.id} · {task.name}</span>
            <Button variant="outline" size="sm" onClick={() => attach(task, start)}>{attached ? l('定位','Focus') : l('恢复','Resume')}</Button>
            {attached && <Button variant="ghost" size="sm" onClick={() => detach(task.id, false)}>{l('分离','Detach')}</Button>}
            <Button variant="dangerAction" size="sm" disabled={!!session && !attached && session.connectionStatus.phase === 'connecting'} onClick={() => ask(task)}>{l('结束','End')}</Button>
          </div>;
        })}
      </section>;
    })}
  </>;
}
