import { useRef, useState } from 'react';
import { Bell, ChevronRight, History, Play, Send, Terminal, X } from 'lucide-react';
import { getTerminalTimelineWidth, TerminalTimeline } from '@/components/terminal/TerminalTimeline';
import { IS_ANDROID } from '@/lib/platform';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Choice, Confirm, useLabel } from '../operations/controls';

type Exit = '0' | '1' | '?' | 'running';
type Run = {
  id: number;
  command: string;
  start: string;
  exit: Exit;
  seconds: number;
  alert?: string;
  expired?: boolean;
};
const sample = "git log -5 --oneline";
const timelineWidth = getTerminalTimelineWidth(14);

// The demo's accessible time buttons live on the command rows, outside this visual rail.
function markDecorative(rail: HTMLElement | null) {
  rail?.setAttribute('aria-hidden', 'true');
}
const multiline = "git log --oneline |\n  head -n 5";
function connection(background: boolean, scene: string) {
  return {
    background, online: true, generation: 1, shell: 'bash',
    draft: scene === '14' ? multiline : sample, runs: [] as Run[],
    message: '', selected: 0,
  };
}
type Connection = ReturnType<typeof connection>;
const lastRun = (c: Connection) => c.runs.at(-1);
const running = (c: Connection) => lastRun(c)?.exit === 'running';
const enhanced = (c: Connection) => ['bash', 'zsh', 'preset'].includes(c.shell);

export function CommandDesk({ scene }: { scene: string }) {
  const l = useLabel();
  const [tabs, setTabs] = useState(() => (scene === '17' ? [false, false] : [false, false, true])
    .map(bg => connection(bg, scene)));
  const [active, setActive] = useState(scene === '16' ? 2 : 0);
  const [history, setHistory] = useState<string[]>([]);
  const [clear, setClear] = useState(false);
  const [broadcast, setBroadcast] = useState(false);
  const [notices, setNotices] = useState<{index: number; run: Run}[]>([]);
  const [timeline, setTimeline] = useState(['15', '16'].includes(scene));
  const [notify, setNotify] = useState(true);
  const [threshold, setThreshold] = useState('3');
  const [duration, setDuration] = useState('180');
  const [result, setResult] = useState('0');
  const [panel, setPanel] = useState<'history' | 'alerts'>(scene === '16' ? 'alerts' : 'history');
  const sequence = useRef(0);
  const editor = useRef<HTMLTextAreaElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const tab = tabs[active];
  const busy = running(tab);
  const ready = tab.online && !busy;
  const exact = enhanced(tab);
  const limits = Number(threshold);
  const valid = Number.isInteger(limits) && limits >= 1 && limits <= 120;
  const tabName = (index: number) => index === 2 ? l('后台 · ops', 'Background · ops') : 'SSH ' + (index + 1);
  const summary = (r: Run) => r.exit === 'running' ? l('运行中', 'Running')
    : r.seconds + ' s · ' + (r.exit === '?' ? l('结果未知', 'Unknown result') : 'exit ' + r.exit);
  const update = (patch: Partial<Connection>) =>
    setTabs(prev => prev.map((item, i) => i === active ? { ...item, ...patch } : item));

  function reconnect(c: Connection, shell = c.shell): Connection {
    return { ...connection(false, scene), generation: c.generation + 1, shell, draft: '',
      message: l('新连接独立跟踪，旧连接的结束事件已忽略。', 'New connection. Previous events are ignored.') };
  }

  function toggleConnection() {
    setBroadcast(false);
    if (!tab.background) {
      update(tab.online ? { online: false, runs: [], draft: '', selected: 0,
        message: l('跟踪已停止，无法确定未结束命令的结果。', 'Tracking stopped. Pending results are unknown.') }
        : reconnect(tab));
    } else {
      update({ online: !tab.online, selected: 0, message: tab.online
        ? l('原任务继续运行。可模拟离线结束。', 'Task continues. You can simulate an offline exit.')
        : l('已恢复 ops 原实例。未补发通知或导入历史。', 'Original ops session restored. No alert or history replay.') });
    }
  }

  function submit(sendToBoth = false, draft = tab.draft) {
    setBroadcast(false);
    if (!ready || !draft.trim()) return;
    if (/[|\\]\s*$/.test(draft)) {
      update({ draft: draft + '\n', message: l('等待续行，尚未提交。', 'Waiting for continuation.') });
      editor.current?.focus();
      return;
    }
    const targets = sendToBoth ? [0, 1] : [active];
    const next = [...tabs];
    const recorded: string[] = [];
    for (const i of targets) {
      const c = tabs[i];
      if (!c.online || running(c)) continue;
      const precise = enhanced(c);
      // Legacy samples only illustrate simple single-line prompt recognition.
      const command = c.shell !== 'events' && (precise || !draft.includes('\n')) ? draft : '';
      if (command) recorded.push(command);
      const run: Run = { id: ++sequence.current, command, start: new Date().toTimeString().slice(0, 8),
        seconds: 0, exit: 'running' };
      next[i] = { ...c, draft: '', selected: 0, runs: [...c.runs.slice(-499), run],
        message: sendToBoth ? l('仅空闲且已连接的普通标签接收。', 'Sent only to connected, idle SSH tabs.')
          : l('已开始。选择耗时与结果来模拟结束。', 'Started. Choose a duration and outcome below.') };
    }
    setTabs(next);
    if (recorded.length) setHistory(prev => [recorded[0], ...prev.filter(item => item !== recorded[0])].slice(0, 30));
    requestAnimationFrame(() => viewport.current?.scrollTo(0, viewport.current.scrollHeight));
  }

  function finish() {
    const current = lastRun(tab);
    if (!current || !busy || !valid) return;
    const seconds = Number(duration);
    const app = result === 'osc9';
    const alert = !tab.online || !notify ? undefined : app ? 'OSC 9' :
      seconds >= limits * 60 ? l('命令结束', 'Command finished') : undefined;
    const finished: Run = { ...current, seconds, alert, exit: result === '1' || result === '?' ? result : '0' };
    if (alert) setNotices(prev => [{ index: active, run: finished }, ...prev].slice(0, 500));
    update({ runs: [...tab.runs.slice(0, -1), finished],
      message: !tab.online ? l('已离线结束，恢复后查看。', 'Finished offline. Reattach to view.')
        : alert ? alert + ' · ' + summary(finished)
        : l('命令已结束。通知关闭或未达阈值。', 'Finished. Notifications off or below threshold.') });
    if (tab.online) requestAnimationFrame(() => editor.current?.focus());
  }

  function locate(index: number, r: Run) {
    setBroadcast(false);
    setActive(index);
    const current = tabs[index].runs.find(item => item.id === r.id);
    const expired = !current || current.expired;
    setTabs(prev => prev.map((c, i) => i === index ? { ...c, selected: expired || !c.online ? 0 : r.id,
      message: !c.online && c.background ? l('请先恢复原会话。', 'Reattach first.') : expired
        ? l('位置已超出回滚范围。', 'Position outside scrollback.') : l('已定位执行 #', 'Located run #') + r.id } : c));
    if (!expired && tabs[index].online) requestAnimationFrame(() => {
      const output = viewport.current;
      const row = output?.querySelector<HTMLElement>('[data-run="' + r.id + '"]');
      if (!row || !output) return;
      if (!IS_ANDROID) row.focus({ preventScroll: true });
      output.scrollTop += row.getBoundingClientRect().top - output.getBoundingClientRect().top;
    });
  }

  function insert(text: string) {
    setBroadcast(false);
    update({ draft: text, message: l('仅插入，提交后才记录。', 'Inserted. Submit to record.') });
    editor.current?.focus();
  }

  const generic = l('命令正文不可用', 'Command unavailable');
  const caption = tab.background ? 'ops · ID 69da0f27b0da8501' : l('普通 SSH · 连接 #', 'SSH · connection #') + tab.generation;
  const showTimeline = timeline && tab.online;
  const rows = tab.runs.filter(r => !r.expired);
  const sections = [
    ['history', l('历史', 'History'), history.length],
    ['alerts', l('通知', 'Alerts'), notices.length],
  ] as const;
  return <div className="agent-layout">
    <section className="agent-main">
      <div className="agent-tools">
        {tabs.map((item, i) => <Button key={i} size="sm" variant="choice" aria-pressed={i === active}
          onClick={() => {setBroadcast(false); setActive(i);}}>{tabName(i)}{running(item) && item.online && ' •'}</Button>)}
        <Button className="ml-auto" variant="outline" size="sm" onClick={toggleConnection}>
          {tab.background ? tab.online ? l('分离', 'Detach') : l('恢复', 'Resume')
            : tab.online ? l('断开', 'Disconnect') : l('重连', 'Reconnect')}
        </Button>
      </div>
      {!tab.background && <div className="border-b px-3 py-2">
        <Choice label={l('模拟新登录', 'New login')} value={tab.shell} change={v => { setBroadcast(false); update(reconnect(tab, v)); }} options={[
          ['bash', 'Agent · Bash'], ['zsh', 'Agent · Zsh'], ['preset', l('运维预装 · Bash', 'Preinstalled · Bash')],
          ['events', l('Agent · 仅报告起止', 'Agent · timing only')],
          ['absent', l('未安装', 'Not installed')], ['old', l('旧版 Agent', 'Older Agent')],
          ['denied', l('不可执行', 'Permission denied')], ['timeout', l('识别超时', 'Timed out')], ['fish', 'Agent · fish'],
        ]} />
      </div>}
      <div className="agent-screen">
        <div className="flex flex-wrap items-center gap-2 border-b pb-2 font-sans text-xs">
          <Terminal size={15}/>{caption}
          <span className="ml-auto text-primary">{!tab.online ? tab.background ? l('已分离', 'Detached') : l('已断开', 'Offline')
            : tab.shell === 'events' ? l('仅计时 · 无正文', 'Timing only') : exact ? l('Agent · 命令增强', 'Agent · Enhanced') : l('兼容识别 · 仅演示单行', 'Fallback · single-line demo')}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-sans text-xs">
          <label className="flex items-center gap-2"><Switch checked={timeline} onCheckedChange={setTimeline}/>{l('时间线', 'Timeline')}</label>
          {showTimeline && <Button size="sm" variant="ghost" className="ml-auto" disabled={!rows.length}
            onClick={() => update({selected: 0, runs: tab.runs.map(r => r.id === rows[0].id ? {...r, expired: true} : r),
              message: l('最早位置已超出回滚范围，标记已移除。', 'First position expired. Marker removed.')})}>
            {l('模拟淘汰最早位置', 'Expire first position')}
          </Button>}
        </div>
        <div ref={viewport} className="agent-output" key={active}>
          <div className="relative min-h-full" style={{ paddingLeft: showTimeline ? timelineWidth + 8 : 0 }}>
            {showTimeline && <TerminalTimeline width={timelineWidth} railRef={markDecorative}/>}
            {tab.online && rows.map(r => <div key={r.id} className="relative py-1">
              {showTimeline && <button type="button" className="agent-time absolute z-10 text-right tabular-nums text-muted-foreground/75 hover:text-foreground"
                style={{ left: -timelineWidth - 8, width: timelineWidth }} title={r.start + ' · ' + summary(r)}
                aria-label={l('定位命令', 'Locate command') + ' #' + r.id + ' · ' + r.start + ' · ' + (r.command || generic)}
                onClick={() => locate(active, r)}>
                {r.start}<span aria-hidden className="absolute right-[3px] top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-primary/75 ring-2 ring-background"/>
              </button>}
              <div data-run={r.id} tabIndex={-1} className="agent-run" data-active={tab.selected === r.id}>
                <span className="text-primary">$ </span>{r.command || generic}
                <div className="text-xs text-muted-foreground">#{r.id} · {summary(r)}</div>
              </div>
            </div>)}
            {!tab.online && <p className="py-3 text-muted-foreground">{tab.background ? l('原 Shell 保留在远端。', 'Shell retained.') : l('普通 SSH 不保留后台实例。', 'No persistent host.')}</p>}
            {ready && <div className="py-2">
              <span className="text-primary">demo@web.demo</span> ~/project
              <div className="mt-1 flex gap-2"><span>$</span>
                <textarea ref={editor} rows={3} spellCheck={false} autoComplete="off" value={tab.draft}
                  aria-label={l('模拟命令，不要输入敏感信息', 'Demo input. Avoid secrets.')}
                  placeholder={l('输入示例命令，请勿输入敏感信息', 'Demo commands only, no secrets')}
                  className="min-w-0 flex-1 resize-none rounded bg-transparent px-1 outline-offset-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-ring"
                  onChange={e => {setBroadcast(false); update({ draft: e.target.value });}}
                  onKeyDown={e => {
                    if (e.nativeEvent.isComposing) return;
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
                    if (e.ctrlKey && e.key === 'c' && e.currentTarget.selectionStart === e.currentTarget.selectionEnd) {
                      e.preventDefault(); insert('');
                    }
                  }} />
              </div>
            </div>}
          </div>
        </div>
        {ready && broadcast && <div className="font-sans"><Confirm message={l('将当前命令发往已连接且空闲的 SSH 1 和 SSH 2？', 'Send to both connected, idle SSH tabs?')}
          confirm={() => submit(true)} cancel={() => {setBroadcast(false); editor.current?.focus();}}/></div>}
        {ready && !broadcast && <div className="flex flex-wrap items-center gap-1 font-sans">
          <Button size="sm" variant="ghost" onClick={() => insert(multiline)}>{l('多行示例', 'Multiline')}</Button>
          <Button size="sm" variant="ghost" disabled={!history.length} onClick={() => insert(history[0])}>{l('召回', 'Recall')}</Button>
          <Button size="sm" variant="ghost" onClick={() => insert('')}>{l('取消输入', 'Clear input')}</Button>
          {!tab.background && <Button size="sm" variant="outline" disabled={!tab.draft.trim()} onClick={() => setBroadcast(true)}>{l('广播至 SSH 1 / 2', 'Send to SSH 1 / 2')}</Button>}
          <Button className="ml-auto" size="sm" disabled={!tab.draft.trim()} onClick={() => submit()}><Play />{l('执行', 'Run')}</Button>
        </div>}
      </div>
      {busy && <div className="space-y-2 border-t p-3">
        <Choice label={l('模拟总耗时', 'Total time')} value={duration} change={setDuration}
          options={['12','179','180','300','7200'].map(v => [v, v + ' s'])} />
        <Choice label={l('模拟结果', 'Outcome')} value={result} change={setResult}
          options={[['0', 'exit 0'], ['1', 'exit 1'], ['?', l('退出码未知', 'No exit code')], ['osc9', 'OSC 9 + exit 0'], ['both', 'Agent + OSC 633 · exit 0']]} />
        <div className="flex flex-wrap gap-1">
          {tab.online && <Button size="sm" variant="outline" onClick={() => update({message: l('交互内容已排除，仅保留外层命令。', 'Interactive input excluded. Only the outer command remains.')})}>
            {l('模拟密码或 Codex 输入', 'Password or Codex input')}</Button>}
          <Button size="sm" className="ml-auto" disabled={!valid} onClick={finish}>{tab.online ? l('模拟结束', 'Finish') : l('离线结束', 'Finish offline')}</Button>
        </div>
      </div>}
      <div className="agent-feedback" role="status">{tab.message || l('Enter 执行，Shift + Enter 换行。请勿输入敏感信息。', 'Enter to run, Shift + Enter for newline. Avoid secrets.')}</div>
    </section>
    <aside className="agent-side">
      <div className="agent-tools">
        {sections.map(([id, title, count]) => <Button size="sm" className="flex-1 px-1" key={id} variant="choice" aria-pressed={panel === id}
          onClick={() => { setPanel(id); setClear(false); }}>{title} {count}</Button>)}
      </div>
      <div className="space-y-2 border-b p-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2"><Switch checked={notify} onCheckedChange={setNotify}/>{l('通知', 'Alerts')}</label>
          <label className="flex items-center gap-1">≥ <Input type="number" min={1} max={120} className="h-7 w-16 px-1" value={threshold}
            aria-invalid={!valid} onChange={e => setThreshold(e.target.value)} /> min</label>
        </div>
        {!valid && <p role="alert">{l('请输入 1–120 的整数。', 'Enter 1–120 whole minutes.')}</p>}
      </div>
      <div className="agent-feed">
        {panel === 'history' && (!history.length ? <p><History/>{l('执行后记录，重复命令置顶。', 'Run a command to record it. Repeats move to the top.')}</p>
          : <>{history.map(text => <div className="flex items-center border-b" key={text}>
            <button className="agent-item flex-1 border-0" disabled={!ready} onClick={() => insert(text)}>
              <small className="flex items-center">{l('插入到当前终端', 'Insert into terminal')}<ChevronRight size={12}/></small>{text}</button>
            <Button size="icon-sm" variant="ghost" disabled={!ready} title={l('发送并执行', 'Send and run')} aria-label={l('发送并执行', 'Send and run')} onClick={() => submit(false,text)}><Send/></Button>
            <Button size="icon-sm" variant="dangerIcon" aria-label={l('删除记录', 'Delete entry')} onClick={() => setHistory(history.filter(x => x !== text))}><X/></Button>
          </div>)}
            {clear ? <Confirm danger message={l('清空本机命令历史？', 'Clear local command history?')} cancel={() => setClear(false)}
              confirm={() => {setHistory([]); setClear(false);}}/> : <Button size="sm" variant="ghost" onClick={() => setClear(true)}>{l('清空历史', 'Clear history')}</Button>}</>)}
        {panel === 'alerts' && (!notices.length ? <p><Bell/>{l('命令结束并达到阈值后在这里提醒。', 'Commands reaching the threshold appear here when finished.')}</p>
          : notices.map(({index,run}) => <button key={run.id} className="agent-item" onClick={() => locate(index,run)}>
            <small>{tabName(index)} · {run.alert} · {summary(run)}</small>{run.command || generic}</button>))}
      </div>
    </aside>
  </div>;
}
