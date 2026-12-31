import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Cable, MessageSquareText, Monitor, Unplug, UserCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n';
import { emitQuickConnect } from '@/lib/quick-connect-event';
import { useAiConfigStore } from '@/store/ai';
import { useCredentialsStore } from '@/store/credentials';
import { useSettingsDialogStore } from '@/store/settings-dialog';
import { useTabsStore } from '@/store/tabs';
import type { Environment } from '../workspace';
import { Choice, useLabel, type Start } from '../operations/controls';
import { openShell } from '../workspace-actions';
import { loadAssistant, showAssistant } from './assistant';
import { interrupt, openSample, type Protocol } from './sessions';
import { choosePorts, type Enumeration } from '../../remote/stream';

const pages = [
  { id: 'SC-16', icon: Monitor, title: ['图形桌面', 'Remote desktops'] },
  { id: 'SC-17', icon: Cable, title: ['Telnet 与串口', 'Telnet & serial'] },
  { id: 'SC-18', icon: MessageSquareText, title: ['助手对话', 'AI conversations'] },
  { id: 'SC-19', icon: UserCheck, title: ['插入与接管', 'Insert & take over'] },
] as const;

function Disconnect({ type, start }: { type: Protocol | 'ssh'; start: Start }) {
  const l = useLabel();
  const sessions = useTabsStore(state => state.sessions);
  const [selection, setSelection] = useState('');
  const [failed, setFailed] = useState(false);
  const targets = sessions.filter(s => s.type === type && s.connectionStatus.phase === 'connected' && s.connector?.isConnected);
  const target = targets.find(s => s.id === selection) ?? (!selection && targets.length === 1 ? targets[0] : null);
  return <div className="mt-auto space-y-2 border-t pt-3">
    {targets.length > 0 && <Choice label={l('断线目标', 'Interrupt')} value={target?.id ?? 'none'}
      options={[['none', l('选择会话', 'Select a session')], ...targets.map<[string, string]>(s => [s.id, s.title + ' · ' + s.id.slice(-5)])]}
      change={id => { setSelection(id); setFailed(false); }} />}
    {failed && <p role="alert" className="text-error-foreground">{l('会话已变化，请重选。', 'Session changed. Select again.')}</p>}
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{targets.length
        ? l('仅中断所选连接一次，重连沿用当前设置。', 'Interrupt once. Current retry settings apply.')
        : l('请先连接模拟会话。', 'Connect a simulated session first.')}</span>
      <Button size="sm" variant="outline" disabled={!target} onClick={() => {
        if (target && interrupt(target.id, target.connector)) start(undefined, target.id);
        else setFailed(true);
      }}><Unplug />{l('模拟断线', 'Interrupt')}</Button>
    </div>
  </div>;
}

const selected: Record<'desktop' | 'stream', Protocol> = { desktop: 'rdp', stream: 'telnet' };

function Remote({ desktop, start }: { desktop: boolean; start: Start }) {
  const l = useLabel();
  const group = desktop ? 'desktop' : 'stream';
  const [type, setType] = useState(selected[group]);
  const [scan, setScan] = useState<Enumeration>('ports');
  const [failed, setFailed] = useState(false);
  const options: Protocol[] = desktop ? ['rdp', 'vnc'] : ['telnet', 'serial'];
  const launch = (failure: boolean) => {
    try { start(undefined, openSample(type, failure)); }
    catch { setFailed(true); }
  };
  return <>
    <div className="flex gap-2">
      {options.map(id => <Button size="sm" className="flex-1" variant="choice" key={id} aria-pressed={type === id}
        onClick={() => { selected[group] = id; setType(id); setFailed(false); }}>
        {id === 'serial' ? l('串口', 'Serial') : id === 'telnet' ? 'Telnet' : id.toUpperCase()}
      </Button>)}
    </div>
    {desktop ? <>
      <p>{type === 'rdp'
        ? l('office.demo · 点击 Windows 桌面后打字，用右上角「RDP 工具」发送组合键。右键标签选择「适应窗口大小」。', 'office.demo · Type on the Windows desktop. Send a shortcut from RDP tools at the top right. Right-click the tab to fit the window.')
        : l('studio.demo · 移动鼠标并打字，右键发送组合键。调整窗口，对照画面尺寸和刷新计数。', 'studio.demo · Move the pointer, type and try key sequences from the context menu. Resize and check the dimensions and refresh count.')}</p>
      <p className="text-xs text-muted-foreground">{l('画布只回显操作。拒绝示例使用 reject.demo，关闭该标签后可打开正常示例。', 'Canvas feedback only. Close the rejected tab for reject.demo and open the normal sample.')}</p>
    </> : type === 'telnet' ? <>
      <p>{l('router.demo · 在终端依次输入示例用户名和密码。密码不回显，输错可重试。', 'router.demo · Enter the sample login and password. Password input is hidden. Retry after an incorrect login.')}</p>
      <code className="rounded-md bg-muted px-3 py-2">demo / demo · help · hostname · exit</code>
    </> : <>
      <Choice label={l('快连首次扫描', 'First scan')} value={scan} change={value => setScan(value as Enumeration)}
        options={[['ports', 'COM3 / COM7 / COM9'], ['empty', l('无设备', 'Empty')], ['error', l('枚举失败', 'Scan failure')]]} />
      <p>{l('在快连中填写 COM7，刷新后核对名称和参数。连接后发送 PING 查看 PONG。COM9 模拟设备占用。', 'Enter COM7 in Quick connect. Refresh and check the name and settings. Send PING for PONG. COM9 simulates a busy port.')}</p>
    </>}
    {failed && <p role="alert" className="text-error-foreground">{l('未能打开示例，请重试。', 'Unable to open sample. Retry.')}</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" onClick={() => launch(false)}>{type === 'serial' ? l('打开 COM3', 'Open COM3') : l('打开示例', 'Open sample')}<ArrowRight /></Button>
      <Button size="sm" variant="outline" onClick={() => start(() => {
        if (type === 'serial') choosePorts(scan);
        emitQuickConnect(type);
      })}>{l('快速连接', 'Quick connect')}</Button>
      {type !== 'telnet' && <Button size="sm" variant="outline" onClick={() => launch(true)}>
        {type === 'serial' ? l('设备占用', 'Busy port') : l('连接被拒', 'Rejection')}
      </Button>}
    </div>
    <Disconnect key={type} type={type} start={start} />
  </>;
}

function Assistant({ takeover, start }: { takeover: boolean; start: Start }) {
  const l = useLabel();
  const profiles = useAiConfigStore(state => state.profiles);
  const unlocked = useCredentialsStore(state => state.status === 'unlocked');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const settings = useSettingsDialogStore.getState().openSettings;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const open = async () => {
    setBusy(true);
    try {
      if (!profiles.length) await loadAssistant(false);
      if (mounted.current) start(showAssistant);
    } catch { setFailed(true); setBusy(false); }
  };
  return <>
    {takeover ? <>
      <p>{l('选中已连接的终端，试插入回复中的单行或多行代码。确认前核对目标，最后一行不会补回车。用 Ctrl+C 清空草稿。', 'Focus a connected shell and insert one or several lines. Check the target before confirming. No extra Enter is sent. Clear the draft with Ctrl+C.')}</p>
      <p>{l('切到「接管会话」，选 SSH 或本地终端与「逐条确认」，输入「查看主机名」。等待授权时切换焦点，再允许、拒绝或停止。', 'Open Take over, select SSH or local and confirm each command. Ask for the host name. Change focus before approving, rejecting or stopping.')}</p>
      <code className="rounded-md bg-muted p-2 text-xs">hostname · {l('仅回显绑定目标，手动输入或断线会停止接管', 'Bound session only. Input or disconnection stops takeover.')}</code>
    </> : <>
      <p>{l('选择示例配置，发送「如何确定我在哪台主机？」。生成中可停止，完成后可重新生成。切换「关联当前话题」，比较历史和新话题。', 'Select a preset and ask “Which host am I on?” Stop a reply or regenerate it. Toggle linked context to compare history and new topics.')}</p>
      <div className="space-y-1 rounded-md border bg-background/60 p-3 text-xs">
        <p><strong>guide</strong> · {l('分步说明和多行代码', 'Walkthrough with multiple lines of code')}</p>
        <p><strong>quick</strong> · {l('单行命令', 'Single command')}</p>
        <p><strong>offline</strong> · {l('模拟失败，换回 guide 后重新生成', 'Simulate failure, switch to guide and regenerate')}</p>
      </div>
    </>}
    <p className="text-xs text-muted-foreground">{unlocked
      ? l('仅预置回复。ENV-06 提供历史话题和双终端。', 'Preset replies only. ENV-06 includes history and two terminals.')
      : l('请先解锁示例凭据保险库。', 'Unlock the sample vault first.')}</p>
    {failed && <p role="alert" className="text-error-foreground">{l('示例载入失败，请检查保险库后重试。', 'Could not load samples. Check the vault and retry.')}</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={!unlocked || busy} onClick={open}>
        {busy ? l('正在载入…', 'Loading…') : profiles.length ? l('打开助手', 'Open assistant') : l('载入示例并打开助手', 'Load presets and open')}<ArrowRight />
      </Button>
      {takeover && <Button size="sm" variant="outline" onClick={() => start(undefined, openShell('ssh'))}>{l('打开 SSH', 'Open SSH')}</Button>}
      <Button size="sm" variant="outline" disabled={busy} onClick={() => start(() => settings(unlocked ? 'ai' : 'credentials'))}>
        {unlocked ? l('AI 设置', 'AI settings') : l('凭据', 'Credentials')}
      </Button>
    </div>
    {takeover && <Disconnect type="ssh" start={start} />}
  </>;
}

export type RemoteScene = Pick<typeof pages[number], 'title'> & {
  remote: true;
  scene: typeof pages[number]['id'];
  sessionId?: string;
};

interface RemoteProps {
  active?: RemoteScene['scene'];
  environment: Environment;
  onStart: (scene: RemoteScene, afterClose?: () => void) => void;
}

export function RemoteScenes({ onStart, active, environment }: RemoteProps) {
  const [page, setPage] = useState(pages.find(p => p.id === active) ?? pages[environment === 'ENV-06' ? 2 : 0]);
  const lang = useI18n().locale === 'zh-CN' ? 0 : 1;
  const l = useLabel();
  const start: Start = (afterClose, sessionId) => onStart({ remote: true, scene: page.id, title: page.title, sessionId }, afterClose);
  return <div className="grid grid-cols-[12rem_minmax(0,1fr)] divide-x">
    <nav className="space-y-1 p-3" aria-label={l('远程与 AI', 'Remote & AI')}>
      {pages.map(item => <Button key={item.id} variant="choice" aria-pressed={page === item}
        className="h-auto w-full justify-start gap-3 whitespace-normal px-3 py-2 text-left" onClick={() => setPage(item)}>
        <item.icon aria-hidden />
        <span><span className="block font-mono text-2xs text-muted-foreground">{item.id}</span>{item.title[lang]}</span>
      </Button>)}
    </nav>
    <section className="prototype-detail flex min-w-0 flex-col gap-3 p-5 text-ui">
      <h3 className="flex items-center gap-2 text-base font-semibold"><page.icon size={17} className="text-primary" />{page.title[lang]}</h3>
      {page.id === 'SC-16' || page.id === 'SC-17'
        ? <Remote key={page.id} desktop={page.id === 'SC-16'} start={start} />
        : <Assistant key={page.id} takeover={page.id === 'SC-19'} start={start} />}
    </section>
  </div>;
}
