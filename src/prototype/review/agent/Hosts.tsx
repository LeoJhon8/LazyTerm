import { useEffect, useRef, useState } from 'react';
import { CirclePlus, Monitor, Pencil, Radio, RefreshCw, Server, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Choice, Confirm, useLabel } from '../operations/controls';

type State = 'here' | 'away' | 'other' | 'lost' | 'missing' | 'retry' | 'unknown';
type Capability = 'yes' | 'no' | 'unknown';
type Host = {
  id: string; name: string; state: State; version: string;
  manage: Capability; takeover: Capability; screen: Capability;
  limit: number; batches: { count: number; width: number }[];
  full: boolean; width: number; total: number;
};
const bundled = '0.2.0';
function host(serial: number, name: string, state: State, limit: number, version = bundled): Host {
  return { id: '69da0f27b0da' + String(serial).padStart(4, '0'), name, state, limit, version,
    manage: 'yes', takeover: 'yes', screen: 'yes',
    batches: [], width: 80, full: false, total: 0 };
}
function samples(scene: string): Host[] {
  const old: Host = { ...host(2, 'release', 'away', 500, '0.1.0'), manage: 'no', takeover: 'no' };
  const unknown: Host = { ...host(3, '', 'unknown', 0, ''), manage: 'unknown', takeover: 'unknown', screen: 'unknown' };
  return [
    ...(scene === '10' ? [] : [host(1, 'ops', scene === '11' ? 'other' : 'here', 2000)]),
    old, unknown, { ...unknown, id: '69da0f27b0da8504', name: 'worker', state: 'away', screen: 'yes' },
    { ...host(4, 'logs', 'away', 500, '0.1.0'), manage: 'unknown', takeover: 'unknown' },
  ];
}

// Simplified visual estimate. Keep each batch's original width when trimming older rows.
function appendRows(h: Host, added: number): Partial<Host> {
  const batches = [{ width: h.width, count: added }, ...h.batches];
  let rows = h.limit;
  let bytes = h.version === bundled ? 32 * 1024 * 1024 : Infinity;
  const retained = [];
  for (const batch of batches) {
    const size = 32 * batch.width + 64;
    const count = Math.min(rows, batch.count, Math.floor(bytes / size));
    if (!count) break;
    retained.push({ ...batch, count });
    rows -= count;
    bytes -= size * count;
  }
  return { batches: retained, total: h.total + added };
}

type Operation = 'end' | 'rename' | 'replace' | 'takeover' | 'new';
export function Hosts({ scene }: { scene: string }) {
  const l = useLabel();
  const [list, setList] = useState(() => samples(scene));
  const [selected, setSelected] = useState(list[scene === '09' ? 1 : 0]?.id);
  const [remote, setRemote] = useState(scene === '10' ? '0.1.0' : bundled);
  const [limit, setLimit] = useState('2000');
  const [allow, setAllow] = useState(false);
  const [pending, setPending] = useState<Operation>();
  const [name, setName] = useState('');
  const [notice, setNotice] = useState('');
  const [offline, setOffline] = useState(false);
  const [source, setSource] = useState('tree');
  const serial = useRef(8505);
  const form = useRef<HTMLDivElement>(null);
  const focusTarget = useRef<HTMLElement | null>(null);
  const [simulateLoss, setSimulateLoss] = useState(false);
  const h = list.find(item => item.id === selected);
  const labels: Record<State, string> = {
    here: l('已附着', 'Attached'), away: l('已分离', 'Detached'), other: l('其他端占用', 'In use elsewhere'),
    lost: l('连接中断', 'Disconnected'), missing: l('原 ID 不可用', 'Original ID unavailable'),
    retry: l('重连中', 'Reconnecting'), unknown: l('占用未知', 'Unknown attachment'),
  };
  const ability = (v: Capability) => v === 'yes' ? l('支持', 'Supported') : v === 'no' ? l('不支持', 'Unsupported') : l('未知', 'Unknown');
  const guidance = l('请恢复原会话，保存工作后在原 Shell 中执行 exit。', 'Resume the original session, save work and run exit in its shell.');
  const original = h && h.state !== 'missing';
  const mutable = original && h.manage !== 'no' && h.state !== 'retry';
  const retained = h?.batches.reduce((sum, b) => sum + b.count, 0) ?? 0;
  const updated = remote === bundled;
  const conflict = h?.state === 'other';
  const duplicate = !!name.trim() && list.some(item => item.state !== 'missing' &&
    (pending !== 'rename' || item.id !== selected) && item.name === name.trim());
  const invalidName = duplicate || (pending === 'rename' && !name.trim()) ||
    (!!name.trim() && !/^[a-zA-Z0-9_-]{1,128}$/.test(name.trim()));
  const capabilities = h && [
    [l('重命名', 'Rename'), ability(h.manage)], [l('结束', 'End'), ability(h.manage)],
    [l('接管', 'Takeover'), ability(h.takeover)], [l('画面恢复', 'Redraw'), ability(h.screen)],
  ];

  useEffect(() => {
    if (pending) {
      const element = form.current?.querySelector<HTMLElement>('input, button');
      element?.focus();
    } else if (focusTarget.current) {
      const target = focusTarget.current;
      focusTarget.current = null;
      if (target.isConnected && !target.matches(':disabled')) target.focus();
      else document.getElementById('agent-details')?.focus();
    }
  }, [pending]);

  function patch(change: Partial<Host>, feedback = '') {
    setList(prev => prev.map(item => item.id === selected ? { ...item, ...change } : item));
    setNotice(feedback);
  }
  function begin(operation: Operation) {
    focusTarget.current = document.activeElement as HTMLElement;
    setSimulateLoss(false);
    setName(operation === 'rename' ? h?.name ?? '' : '');
    setNotice('');
    setPending(operation);
  }
  function close() {
    setPending(undefined);
  }
  function createSample(displayName: string, state: State) {
    const next = host(serial.current++, displayName, state, updated ? Number(limit) : 500, remote);
    if (!updated) next.manage = next.takeover = 'unknown';
    return next;
  }
  function apply() {
    if (!pending || offline || invalidName) return;
    close();
    if (pending === 'replace') {
      if (simulateLoss) {
        setOffline(true);
        setNotice(l('替换结果未知。请刷新核对程序与列表，未自动重试。', 'Unknown result. Refresh executable and sessions. No retries.'));
        return;
      }
      setRemote(bundled);
      setNotice(l('程序已更新，已重新读取列表。原宿主保持不变。', 'Executable updated. List refreshed. Existing hosts unchanged.'));
    } else if (pending === 'new') {
      const next = createSample(name.trim(), 'here');
      setList([next, ...list]);
      setSelected(next.id);
      setNotice(l('已创建并附着新实例。', 'Created and attached.'));
    } else if (original) {
      if (pending === 'takeover') {
        if (conflict && allow && h.takeover === 'yes') patch({state: 'here'}, l('已接管，原端停止自动恢复。', 'Attached. Previous client stopped reconnecting.'));
        else setNotice(l('占用尚未核实，未接管。请刷新。', 'Attachment unknown. Refresh before takeover.'));
      } else if (h.manage !== 'yes') {
        setNotice(pending === 'end' ? l('缺少管理信息，结束未确认。', 'Missing management information. End unconfirmed. ') + guidance
          : l('无法确认重命名结果。请刷新核对原 ID，任务未重启。', 'Rename unconfirmed. Refresh to check the original ID. Task not restarted.'));
      } else if (pending === 'rename') {
        patch({ name: name.trim() }, l('已重命名，实例 ID 不变。', 'Renamed. ID unchanged.'));
      } else {
        const remaining = list.filter(item => item.id !== selected);
        setList(remaining);
        setSelected(remaining[0]?.id);
        setNotice(l('已结束选定实例并释放回滚。', 'Selected session ended. Scrollback released.'));
      }
    }
  }
  function attach() {
    if (!original) return;
    if (h.state === 'here') {
      setNotice(l('已定位已有标签，未重复附着。', 'Focused existing tab. No second attachment.'));
      document.getElementById('agent-view')?.focus();
    } else if (conflict || h.state === 'unknown') {
      if (!allow) setNotice(l('未确认空闲。默认不接管，请先检查接管设置。', 'Not known to be free. Takeover disabled by default.'));
      else begin('takeover');
    } else if (h.state === 'lost') patch({state: 'retry'}, l('正在核对账号、路径和原 ID…', 'Checking account, path and ID…'));
    else patch({state: 'here'}, l('原 ID 已就绪，保留工作目录和进程。', 'Original ID ready. Process and directory retained.'));
  }
  function replaceOriginal() {
    if (!h) return;
    const replacement = createSample(h.name, 'away');
    setList([...list.map(item => item.id === h.id ? { ...item, state: 'missing' as const, batches: [] } : item), replacement]);
    setNotice(l('固定标签仍指向原 ID。同名实例未连接。', 'Pinned tab still targets the original ID. Replacement not attached.'));
  }
  const action = pending === 'replace' ? l('更新 Agent', 'Update Agent') : pending === 'new' ? l('新建后台会话', 'New background session')
    : pending === 'rename' ? l('重命名', 'Rename') : pending === 'end' ? l('结束后台会话', 'End session') : l('接管', 'Take over');
  const prompt = pending === 'replace'
    ? 'demo@web.demo:22 · Linux x86_64 · ~/.local/bin/lazyterm-agent · ' + remote + ' → ' + bundled + ' · ' +
      l('只替换当前账号的程序，不使用 sudo。已运行的宿主不会重启或升级。', 'Current account only, no sudo. Running hosts will not restart or upgrade.')
    : pending === 'new' ? 'demo@web.demo · Agent ' + remote + ' · ' + l('最多保留 ', 'Up to ') + (updated ? limit : '500') + l(' 行', ' rows')
    : 'demo@web.demo · ' + (h?.name || '—') + ' · ' + h?.id + (pending === 'end' ? l('，未保存的工作可能丢失。', '. Unsaved work may be lost.')
      : pending === 'takeover' ? l('，原端将断开。', '. Disconnect the current client.') : '');

  return <div className="agent-layout agent-hosts">
    <aside className="agent-side">
      <div className="agent-tools">
        <Server size={16}/><strong>web.demo</strong>
        <Button className="ml-auto" size="icon-sm" variant="ghost" aria-label={l('刷新列表', 'Refresh')} onClick={() => {
          setOffline(false); setPending(undefined); setNotice(l('已按原 ID 重新核对，未重试任何变更。', 'Refreshed by ID without repeating changes.'));
        }}><RefreshCw/></Button>
        <Button size="sm" variant="outline" disabled={offline || !!pending} onClick={() => begin('new')}><CirclePlus/>{l('新建', 'New')}</Button>
      </div>
      <div className="space-y-2 border-b p-3">
        <Choice label={l('模拟入口', 'Entry point')} value={source} change={v => {setSource(v);setPending(undefined);setNotice('');}}
          options={[['tree', l('会话树', 'Session tree')], ['list', l('恢复列表', 'Resume list')], ['tab', l('标签', 'Tab')]]}/>
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{l('内置', 'Bundled')} {bundled} · {l('远端', 'Remote')} {offline ? '—' : remote}</span>
          {!updated && !offline && <Button size="sm" variant="outline" disabled={!!pending} onClick={() => begin('replace')}>{l('更新', 'Update')}</Button>}
        </div>
      </div>
      <div className="agent-feed">
        {offline ? <p>{l('列表不可读，刷新后重试。', 'List unavailable. Refresh to retry.')}</p>
          : !list.length ? <p>{l('暂无后台会话。', 'No sessions.')}</p>
          : list.map(item => <button key={item.id} className="agent-item flex items-center gap-2" aria-pressed={selected === item.id}
            onClick={() => { setSelected(item.id); setPending(undefined); setNotice(''); }}>
            <Radio size={15} className="shrink-0 text-primary"/>
            <span className="min-w-0 flex-1 truncate font-mono">{item.name || item.id}
              {source !== 'tree' && <small>{labels[item.state]} · {item.id.slice(-4)}</small>}</span>
            <span className="text-xs text-muted-foreground">Agent</span>
          </button>)}
      </div>
      <div className="space-y-3 border-t p-3 text-xs">
        <strong>{l('连接设置', 'Connection settings')}</strong>
        <Choice label={l('Agent 回滚', 'Scrollback')} value={limit} change={v => { setLimit(v);setPending(undefined); }}
          options={['500','1000','2000','5000','10000'].map(n => [n, n + l(' 行', ' rows') + (n === '2000' ? l(' · 默认', ' · default') : '')])}/>
        <p className="text-muted-foreground">{l('仅新建的兼容会话生效。单会话最多 32 MiB，宽行可能提前淘汰。', 'New compatible sessions only. Wide rows may reach 32 MiB earlier.')}</p>
        <label className="flex items-center gap-2"><Switch checked={allow} onCheckedChange={v => {setAllow(v);setPending(undefined);}}/>{l('接管已附着的后台会话', 'Take over attached sessions')}</label>
        <Button size="sm" variant="ghost" onClick={() => {setOffline(!offline); setPending(undefined); setNotice('');}}>
          {offline ? l('恢复查询', 'Restore access') : l('模拟刷新失败', 'Simulate refresh failure')}</Button>
      </div>
    </aside>
    <section className="agent-main" tabIndex={-1} id="agent-details">
      {pending ? <div ref={form} className="space-y-3 p-4">
        <strong>{action}</strong>
        {pending === 'replace' && <div className="space-y-2 text-xs">
          <p className="font-mono">{l('原文件', 'Existing')} SHA-256 · 57ab…89cd<br/>{l('内置', 'Bundled')} SHA-256 · c90f…78b3</p>
          <label className="flex items-center gap-2"><Switch checked={simulateLoss} onCheckedChange={setSimulateLoss}/>{l('模拟替换时失联', 'Simulate lost response')}</label>
        </div>}
        {(pending === 'rename' || pending === 'new') && <Input autoFocus value={name} aria-label={l('名称', 'Name')} aria-invalid={invalidName}
          placeholder={pending === 'new' ? l('留空使用 ID', 'Leave blank for ID') : l('名称', 'Name')} onChange={e => setName(e.target.value)} />}
        {invalidName ? <div role="alert">{duplicate ? l('名称已被占用。', 'Name already in use.') :
          l('请输入 1–128 位英文字母、数字、连字符或下划线。', 'Use 1–128 letters, digits, hyphens or underscores.')} <Button size="sm" variant="outline" onClick={close}>{l('取消', 'Cancel')}</Button></div>
          : <Confirm message={prompt} danger={pending === 'end' || pending === 'replace'} confirm={apply} cancel={close}/>}
      </div> : offline || !h ? <div className="p-4 text-muted-foreground">{offline ? l('无法确认状态，保留原 ID。请刷新。', 'Status unavailable. ID retained. Refresh.') : l('新建一个后台会话即可查看详情。', 'Create a session to view details.')}</div>
      : <>
        <div className="space-y-2 border-b p-4">
          <div className="flex flex-wrap items-center gap-2"><span className="max-w-full truncate font-mono text-base font-semibold">{h.name || h.id}</span>
            <span className="text-xs text-primary">{labels[h.state]}</span>
            <Button size="sm" className="ml-auto" variant="outline" disabled={!mutable} onClick={() => begin('rename')}><Pencil/>{l('重命名', 'Rename')}</Button>
            <Button size="sm" variant="dangerAction" disabled={!mutable} onClick={() => begin('end')}><Trash2/>{l('结束', 'End')}</Button>
          </div>
          <p className="break-all font-mono text-xs text-muted-foreground">demo@web.demo · {h.id}</p>
          {original && <><div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            <strong>{l('宿主', 'Host')} {h.version || ability('unknown')}</strong>
            {capabilities?.map(([key, value]) => <span key={key}>{key} <span className="text-muted-foreground">{value}</span></span>)}
          </div>
          {h.manage !== 'yes' && <p className="text-xs text-muted-foreground">{h.manage === 'no'
            ? l('原宿主不支持远程管理。', 'Remote management unsupported. ') + guidance
            : l('管理信息未知，操作前仍会核对原 ID。', 'Management unknown. Original ID will be checked.')}</p>}</>}
        </div>
        {original && <div className="agent-tools">
          <Button size="sm" disabled={conflict && h.takeover === 'no'} onClick={attach}>
            {h.state === 'here' ? l('定位已有标签', 'Locate tab') : h.state === 'retry' ? l('模拟核对成功', 'Match ID') :
              conflict && allow ? l('接管', 'Take over') : l('恢复', 'Resume')}</Button>
          {h.state === 'here' && <>
            <Button size="sm" variant="outline" onClick={() => patch({state:'away'}, l('已主动分离，不自动重连。', 'Detached. No automatic retry.'))}>{l('分离', 'Detach')}</Button>
            <Button size="sm" variant="ghost" onClick={() => patch({state:'lost'})}>{l('模拟断网', 'Lose connection')}</Button>
          </>}
          {h.state === 'retry' && <Button size="sm" variant="outline" onClick={() => patch({state:'lost'}, l('查询超时，保留原 ID，可重试。', 'Timed out. ID retained. Retry available.'))}>{l('模拟超时', 'Timeout')}</Button>}
          {h.state !== 'here' && <Button size="sm" variant="ghost" onClick={replaceOriginal}>{l('模拟原任务被同名替换', 'Simulate same-name replacement')}</Button>}
        </div>}
        <div className="agent-screen" tabIndex={-1} id="agent-view">
          <div className="flex flex-wrap items-center gap-2 border-b pb-2 font-sans text-xs"><Monitor size={16}/>
            {original ? l('回滚上限', 'Scrollback limit') + ' · ' + (h.limit ? h.limit + l(' 行', ' rows') : ability('unknown')) : labels.missing}
            {original && h.limit > 0 && <span className="ml-auto">{h.width} × 24</span>}
          </div>
          {h.state !== 'here' ? <p className="pt-3 font-sans text-muted-foreground">
            {!original ? l('原实例不可用，固定标签未切换到同名任务。', 'Original ID unavailable. Pinned tab has not switched.')
              : conflict ? l('另一端正在使用。默认不接管。', 'In use elsewhere. Takeover off by default.')
              : l('核对并恢复后显示画面。', 'Resume to see the screen.')}</p> :
            <div className="space-y-2 py-3">
              <p className="font-sans text-xs text-muted-foreground">{h.limit ? l('估算保留 ', 'Estimate ') + retained + ' / ' + h.total + l(' 行 · 仅内存', ' rows · RAM only')
                : l('可重绘，历史范围未知。', 'Redraw available. History range unknown.')}</p>
              {retained > 0 && !h.full && <p className="text-muted-foreground">[{h.total - retained + 1}] worker …<br/>[{h.total}] worker</p>}
              {h.full ? <div className="border p-3">Codex · ~/project<br/>› _</div> : <p><span className="text-primary">demo@web.demo</span> ~/project $ ▏</p>}
            </div>}
        </div>
        {original && h.limit > 0 && <div className="agent-tools">
          {[500, 12000].map(n => <Button key={n} size="sm" variant="outline"
            onClick={() => patch(appendRows(h, n), l('模拟追加行数', 'Simulated rows added') + ' · ' + n)}>+{n} {l('行', 'rows')}</Button>)}
          <Button size="sm" variant="choice" aria-pressed={h.width === 512} onClick={() => patch({width:h.width === 80 ? 512 : 80})}>{l('宽终端', 'Wide')} · 512</Button>
          <Button size="sm" variant="choice" aria-pressed={h.full} onClick={() => patch({full: !h.full})}>{l('全屏程序', 'Full screen')}</Button>
        </div>}
      </>}
      <div role="status" className="agent-feedback">{notice || l('版本和容量仅作演示。操作不访问真实主机。', 'Illustrative versions and limits. No host access.')}</div>
    </section>
  </div>;
}
