import { useState } from 'react';
import { ArrowRight, Bell, Columns3, FolderTree, Pause, Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { ConnectionPhase } from '@/components/terminal/ConnectionPhase';
import { useI18n } from '@/i18n';
import { useAiTakeoverStore } from '@/services/aiTakeoverService';
import { useAiConfigStore } from '@/store/ai';
import { useCredentialsStore } from '@/store/credentials';
import { useNotificationsStore } from '@/store/notifications';
import { useTabsStore } from '@/store/tabs';
import { useQueue } from '../../transfers';
import { useLabel, type Start } from '../operations/controls';
import { showTree } from '../workspace-actions';
import type { SetupSelection, Workspace } from '../workspace';
import { pages, scene, initialEdgeScene, type EdgeScene } from './index';
import { openLogPanes, pauseLogs, resumeLogs, useFeed, fillNotifications } from './dense';
import { sample, applyFault, queueWaits, pendingBatch, type Fault } from './failures';

interface Props {
  current: Workspace;
  active?: EdgeScene['scene'];
  setup: (selection?: SetupSelection) => void;
  onStart: (scene: EdgeScene, afterClose?: () => void) => void;
}

export function VaultHint() {
  const locked = useCredentialsStore(state => state.status === 'locked');
  const l = useLabel();
  return locked ? <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[100] text-center" role="status">
    <span className="rounded-full border bg-background px-4 py-2 text-sm text-foreground shadow-lg">
      ENV-07 · {l('初始示例主密码', 'Initial sample master password')} <strong className="font-mono text-primary">demo</strong>
    </span>
  </div> : null;
}

function Mobile({ current, setup, start }: Pick<Props, 'current' | 'setup'> & { start: Start }) {
  const l = useLabel();
  const desktop = current.platform === 'desktop';
  return <>
    <p>{l('在 ENV-02 打开 web.demo，输入 echo hello，先不回车。切换横竖屏、平板和键盘占位，检查草稿后再发送。',
      'In ENV-02 open web.demo and type echo hello without pressing Enter. Try rotation, tablet and the keyboard inset before sending.')}</p>
    <p>{l('在 ENV-01 从空树新建 SSH。试试多标签、虚拟按键、历史、快捷命令和移动设置。通过「模式与环境」切换平台或返回桌面。',
      'In ENV-01 add SSH to the empty tree. Try tabs, terminal keys, history, quick commands and settings. Use Mode & environment to switch platforms or return to desktop.')}</p>
    <p className="rounded-md border bg-background/60 p-3 text-xs text-muted-foreground">
      {l('仅预览界面与 SSH。桌面键盘可输入。真机输入法、系统返回、后台服务、权限与性能需另验。',
        'UI and SSH only. Type with your hardware keyboard. Device IME, system back, background services, permissions and performance require a real device.')}
    </p>
    <div className="mt-auto flex flex-wrap gap-2">
      {desktop ? (['android', 'ios'] as const).map(platform => <Button key={platform} size="sm"
        onClick={() => setup({ platform })}>{platform === 'ios' ? 'iOS' : 'Android'}<ArrowRight /></Button>) : <>
        <Button size="sm" onClick={() => start()}>{l('继续体验', 'Continue')}</Button>
        <Button size="sm" variant="outline" onClick={() => setup({ platform: 'desktop' })}>{l('返回桌面', 'Return to desktop')}<ArrowRight /></Button>
      </>}
    </div>
  </>;
}

function Failures({ start }: { start: Start }) {
  const l = useLabel();
  const target = useTabsStore(sample);
  const batch = useQueue(() => pendingBatch()?.id);
  const phase = target?.connectionStatus.phase;
  const connected = phase === 'connected';
  const terminal = !!target?.connectionStatus.terminal;
  const lockedByPassword = useCredentialsStore(state => state.vault?.mode === 'master');
  const configured = useAiConfigStore(state => !!state.profiles.length);
  const pending = useAiTakeoverStore(state => state.status === 'approval' ? state.sessionTitle : '');
  const [failed, setFailed] = useState(false);
  const trigger = (action: Fault) => {
    const id = applyFault(action);
    if (id) start(undefined, id);
    else setFailed(true);
  };
  const combine = (lock: boolean) => start(() => {
    const report = () => toast.error(l('组合等待未能启动，请检查保险库和当前传输。', 'Check the vault and transfer queue before trying again.'));
    void queueWaits(lock).then(ok => { if (!ok) report(); }, report);
  });

  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background/60 px-3 py-2" role="status">
      <code className="text-xs">timeout.demo {target && ' · ' + target.id.slice(-5)}</code>
      {phase ? <ConnectionPhase phase={phase} /> : l('已关闭', 'Closed')}
    </div>
    <p>{l('失败后手动重试，连上后选择一次断线或耗尽重连。关闭目标标签停止重试。要重现首次超时，请关闭目标后再触发。',
      'Retry after a failure, then drop once or exhaust retries. Close the target tab to stop retries or repeat the initial timeout.')}</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={!!target && !terminal} onClick={() => trigger('timeout')}>{l('连接超时', 'Timeout')}</Button>
      <Button size="sm" disabled={!terminal} onClick={() => trigger('restore')}>{l('手动重试', 'Retry manually')}</Button>
      <Button size="sm" variant="outline" disabled={!connected} onClick={() => trigger('drop')}>{l('断线再恢复', 'Drop once')}</Button>
      <Button size="sm" variant="outline" disabled={!connected} onClick={() => trigger('exhaust')}>{l('重连耗尽', 'Exhaust retries')}</Button>
    </div>
    {failed && <p role="alert" className="text-error-foreground">{l('目标已变化，请重新选择。', 'Target changed. Select again.')}</p>}
    <div className="space-y-2 border-t pt-3">
      <h4 className="font-medium">{l('叠加等待', 'Combine waits')}</h4>
      <p>{l('可先打开助手，选「接管会话」和「逐条确认」，让 timeout.demo 查看主机名。在待授权时回来叠加登录与冲突。',
        'Optionally open Take over, select timeout.demo and confirm each command. Ask for the host name, then return here while approval is pending.')}</p>
      <p className="text-xs leading-5 text-muted-foreground">{l('login.demo 密码 demo。web.demo 上传遇同名文件，可跳过或覆盖。加锁时先解锁，初始主密码 demo。关掉接管目标，观察其他任务继续。',
        'Use demo for login.demo. Skip or replace duplicates on web.demo. Unlock first if locked. Initial password is demo. Close the AI target and check other tasks continue.')}</p>
      <div role="status" className="flex flex-wrap gap-2 text-xs text-primary">
        {pending && <span className="break-all">{l('AI 待授权 · ', 'AI approval · ')}{pending}</span>}
        {batch && <span>{batch} · {l('请先处理当前上传', 'Resolve the current upload first')}</span>}
        {!configured && <span>{l('请先从「远程与 AI」载入示例。', 'Load presets under Remote & AI first.')}</span>}
        {!lockedByPassword && <span>{l('保险库未启用主密码，可重置环境。', 'Master password is off. Reset to restore.')}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!connected || !configured} onClick={() => trigger('assistant')}>{l('打开助手', 'Open AI')}</Button>
        <Button size="sm" variant="outline" disabled={!!batch} onClick={() => combine(false)}>{l('登录与冲突', 'Login + conflict')}</Button>
        <Button size="sm" disabled={!!batch || !lockedByPassword} onClick={() => combine(true)}>{l('加锁并排队', 'Lock and queue')}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{l('底栏 × 解除故障并取消本场景的排队上传。手动接管请在助手里停止。',
        'Use × in the bar to release faults and cancel this queued upload. Stop manual takeover in the assistant.')}</p>
    </div>
  </>;
}

function Dense({ start }: { start: Start }) {
  const l = useLabel();
  const { running, id } = useFeed();
  const target = useTabsStore(s => s.sessions.find(session => session.id === id));
  const unread = useNotificationsStore(s => s.notifications.filter(item => !item.read).length);
  const [error, setError] = useState('');
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border bg-background/60 p-3" role="status">
      <code className="text-xs">gateway-01.north.demo</code>
      <span className="text-primary">{running ? l('日志输出中', 'Streaming') : target ? l('日志已暂停', 'Paused') : l('已关闭', 'Closed')}</span>
    </div>
    <p>{l('初始有 120 台分组主机、12 个长名称标签和一个三窗格工作区。展开目录，悬停查看名称，再切换焦点、回滚日志和收起侧栏。',
      'Start with 120 grouped hosts, 12 long tabs and a three-pane workspace. Expand folders, hover over names, switch focus, scroll logs and collapse the sidebar.')}</p>
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" onClick={() => showTree() ? start() : setError(l('请先恢复会话模块。', 'Restore the Sessions module first.'))}>
        <FolderTree />{l('定位会话树', 'Session tree')}</Button>
      <Button size="sm" variant="outline" onClick={() => start(undefined, openLogPanes())}>
        <Columns3 />{target ? l('定位日志', 'Find logs') : l('新建日志分屏', 'New log panes')}</Button>
      <Button size="sm" disabled={!!target && !target.connector?.isConnected} onClick={() => {
        if (running) { pauseLogs(); start(); return; }
        const next = openLogPanes();
        if (resumeLogs()) start(undefined, next);
        else setError(l('请先恢复日志连接。', 'Reconnect the log session first.'));
      }}>{running ? <Pause /> : <Play />}{running ? l('暂停', 'Pause') : l('继续输出', 'Resume logs')}</Button>
    </div>
    <p className="border-t pt-3">{l('在通知中心查看详情、跳转、标记已读或清空。再次填入会更新同一批 32 条通知。退出场景会暂停日志，保留会话。',
      'Open notifications to view details, jump to a session, mark read or clear. Refill updates the same 32 notices. Leaving pauses logs and keeps sessions.')}</p>
    <div className="flex items-center justify-between gap-2">
      <span role="status" className="text-xs text-muted-foreground">{l('未读', 'Unread')} · {unread}</span>
      <Button variant="outline" size="sm" onClick={() => fillNotifications() ? start() : setError(l('请先新建日志分屏。', 'Open log panes first.'))}>
        <Bell />{l('填入示例通知', 'Refill notices')}</Button>
    </div>
    {error && <p role="alert" className="text-error-foreground">{error}</p>}
  </>;
}

export function EdgeScenes({ current, setup, active, onStart }: Props) {
  const l = useLabel();
  const lang = useI18n().locale === 'zh-CN' ? 0 : 1;
  const mobile = current.platform !== 'desktop';
  const selected = active ?? initialEdgeScene(current)?.scene;
  const [page, select] = useState(pages.find(item => item.id === selected) ?? pages[0]);
  const start: Start = (next, id) => onStart(scene(page, id), next);
  const environment = page.id === 'SC-21' ? 'ENV-07' : 'ENV-05';
  return <div className="grid grid-cols-[11rem_minmax(0,1fr)] divide-x">
    <nav className="space-y-1 p-3" aria-label={l('移动与边界', 'Mobile & edge cases')}>
      {(mobile ? pages.slice(0, 1) : pages).map(item => <Button key={item.id} variant="choice" aria-pressed={page === item}
        className="h-auto w-full justify-start gap-3 whitespace-normal px-3 py-2 text-left" onClick={() => select(item)}>
        <item.icon aria-hidden />
        <span><span className="block font-mono text-2xs text-muted-foreground">{item.id}</span>{item.title[lang]}</span>
      </Button>)}
    </nav>
    <section className="prototype-detail flex min-w-0 flex-col gap-3 p-5 text-ui">
      <h3 className="flex items-center gap-2 text-base font-semibold"><page.icon size={17} className="text-primary" />{page.title[lang]}</h3>
      {page.id === 'SC-20' ? <Mobile current={current} setup={setup} start={start} />
        : current.environment !== environment ? <>
          <p>{page.id === 'SC-21'
            ? l('使用异常环境里的超时连接、锁定保险库和中断的上传。', 'Use the timeout, locked vault and failed upload in Failure cases.')
            : l('使用大规模管理里的多级目录、日志分屏和通知。', 'Use the nested folders, log panes and notifications in Large fleet.')}</p>
          <p className="text-xs text-muted-foreground">{l('下一步核对切换范围，取消可保留当前现场。', 'Review the switch next. Cancel to keep the current workspace.')}</p>
          <Button size="sm" className="self-start" onClick={() => setup({ environment })}>{l('选择 ', 'Select ') + environment}<ArrowRight /></Button>
        </> : page.id === 'SC-21' ? <Failures start={start} /> : <Dense start={start} />}
    </section>
  </div>;
}
