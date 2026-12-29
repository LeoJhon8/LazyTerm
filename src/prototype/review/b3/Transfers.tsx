import { create } from 'zustand';
import { Button } from '@/components/ui/button';
import { useSftpPanelStore, type SftpPanelMode } from '@/store/sftp-panel';
import { useSftpPrompts } from '@/store/sftp-transfer';
import { useNotificationsStore } from '@/store/notifications';
import { getCurrentLocale } from '@/i18n';
import { filesFor, normalizePath, type PrototypeFile } from '../../filesystem';
import { useLabel } from './controls';

interface Item {
  local: string;
  remote: string;
  content: string | null;
}
interface Job {
  id: string;
  host: string;
  mode: SftpPanelMode;
  items: Item[];
  done: number;
  skipped: number;
  percent: number;
  state: 'running' | 'waiting' | 'cancelled' | 'failed' | 'complete';
  request?: string;
  conflict?: PrototypeFile;
  timer?: number;
  notification: string;
}
const downloads = new Map<string, PrototypeFile>();
const jobs = new Map<string, Job>();
const useQueue = create(() => ({ rows: [] as Job[], revision: 0 }));
export const useRevision = () => useQueue(s => s.revision);
const active = (job: Job) => job.state === 'running' || job.state === 'waiting';
const progress = (job: Job) => Math.floor(((job.done + job.skipped) * 100 + job.percent) / job.items.length);
let serial = 0;

function publish(changed = false) {
  const rows = [...jobs.values()].reverse();
  useQueue.setState(s => ({ rows, revision: s.revision + Number(changed) }));
  const panel = useSftpPanelStore.getState();
  const running = rows.some(active);
  if (panel.transferActive !== running) panel.setTransferActive(running);
}

function finish(job: Job, state: 'complete' | 'cancelled' | 'failed') {
  if (!active(job)) return;
  window.clearTimeout(job.timer);
  job.state = state;
  useSftpPrompts.setState(s => ({ requests: s.requests.filter(r => r.transferId !== job.id) }));
  const zh = getCurrentLocale() === 'zh-CN';
  const title = { complete: zh ? '传输完成' : 'Completed', cancelled: zh ? '已取消' : 'Cancelled', failed: zh ? '传输失败' : 'Failed' };
  useNotificationsStore.getState().updateNotification(job.notification, {
    type: state === 'failed' ? 'error' : state === 'complete' ? 'success' : 'warning',
    title: title[state], message: job.host + ' · ' + job.id + ' · ' + job.done + '/' + job.items.length,
  });
  publish();
}

function advance(job: Job) {
  const item = job.items[job.done + job.skipped];
  job.percent = 0;
  job.request = undefined;
  job.conflict = undefined;
  if (!item) return finish(job, 'complete');
  job.state = 'running';
  publish();
  const target = job.mode === 'upload' ? filesFor(job.host) : downloads;
  const key = job.mode === 'upload' ? item.remote : item.local;
  function tick() {
    if (job.state !== 'running') return;
    job.percent += 10;
    if (job.percent < 100) {
      publish();
      job.timer = window.setTimeout(tick, 220);
      return;
    }
    const current = target.get(key);
    if (current && (current.content === null) !== (item.content === null)) return finish(job, 'failed');
    if (current && item.content !== null) {
      job.request = crypto.randomUUID();
      job.conflict = current;
      job.state = 'waiting';
      useSftpPrompts.setState(s => ({ requests: [...s.requests, {
        transferId: job.id, requestId: job.request!, host: job.host, kind: job.mode,
        localPath: item.local, remotePath: item.remote, localSymlink: false,
      }] }));
      job.timer = window.setTimeout(() => finish(job, 'cancelled'), 600000);
      publish();
      return;
    }
    commit(job, item);
  }
  job.timer = window.setTimeout(tick, 220);
}

function commit(job: Job, item: Item) {
  if (job.mode === 'upload') filesFor(job.host).set(item.remote, { content: item.content });
  else downloads.set(item.local, { content: item.content });
  job.done++;
  job.percent = 0;
  publish(true);
  advance(job);
}

export function resolve(id: string, request: string, overwrite: boolean) {
  const job = jobs.get(id);
  if (!job || job.request !== request || job.state !== 'waiting') return;
  window.clearTimeout(job.timer);
  const item = job.items[job.done + job.skipped];
  if (overwrite && job.mode === 'download' && downloads.get(item.local) !== job.conflict) return finish(job, 'failed');
  if (overwrite) commit(job, item);
  else { job.skipped++; advance(job); }
}
export function cancel(id: string) {
  const job = jobs.get(id);
  if (job) finish(job, 'cancelled');
}

function enqueue(host: string, mode: SftpPanelMode, path: string, selected: string[]) {
  const id = 'T' + ++serial;
  const items: Item[] = [];
  if (mode === 'upload') {
    for (const name of ['sample-upload.txt', 'report.csv', 'status.log']) {
      items.push({ remote: normalizePath(name, path), local: 'memory://samples/' + id + '/' + name,
        content: 'Prototype ' + id + ' · ' + name + '\n' });
    }
  } else {
    for (const [remote, file] of filesFor(host)) {
      if (selected.some(root => remote === root || remote.startsWith(root + '/'))) {
        items.push({ remote, content: file.content, local: 'memory://downloads/' + host + remote });
      }
    }
  }
  if (!items.length) return;
  const notification = useNotificationsStore.getState().addNotification({
    type: 'info', source: 'sftp', title: 'SFTP · ' + id, message: host,
  });
  const job: Job = { id, host, mode, items, done: 0, skipped: 0, percent: 0, state: 'running', notification };
  jobs.set(id, job);
  advance(job);
}

export function Transfers({ host, path, selected, unavailable }: {
  host: string; path: string; selected: string[]; unavailable: boolean;
}) {
  const mode = useSftpPanelStore(s => s.mode);
  const rows = useQueue(s => s.rows).filter(job => job.host === host);
  const l = useLabel();
  const labels = { running: l('传输中','Transferring'), waiting: l('等待选择','Waiting'), cancelled: l('已取消','Cancelled'),
    failed: l('失败','Failed'), complete: l('完成','Complete') };
  return <div className="space-y-2 p-2 text-xs">
    <div className="flex flex-wrap items-center justify-between gap-1">
      <span className="text-muted-foreground">{mode === 'upload' ? l('3 个内存样例','3 samples') : l('已选 ','Selected ') + selected.length}</span>
      <Button size="sm" disabled={unavailable || (mode === 'download' && !selected.length)}
        onClick={() => enqueue(host, mode, path, selected)}>{mode === 'upload' ? l('上传一组','Upload batch') : l('下载所选','Download')}</Button>
    </div>
    <div className="max-h-[26vh] space-y-2 overflow-y-auto">
      {rows.map(job => {
        const item = job.items[job.done + job.skipped];
        return <div key={job.id} className="space-y-1 rounded-md border bg-background/50 p-2">
          <div className="flex justify-between gap-1"><strong>{job.id} {job.mode === 'upload' ? '↑' : '↓'} {labels[job.state]}</strong>
            <span>{job.done}/{job.items.length} · {l('跳过','Skipped')} {job.skipped}</span></div>
          {item && <p className="truncate" title={item.remote}>{item.remote.split('/').pop()} · {job.percent}%</p>}
          <div role="progressbar" aria-label={job.id} aria-valuenow={progress(job)} className="h-1 overflow-hidden rounded bg-muted">
            <div className="h-full bg-primary" style={{ width: progress(job) + '%' }} />
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1">
            <span className="mr-auto">{progress(job)}%</span>
            {active(job) ? <>
              <Button size="sm" variant="ghost" onClick={() => finish(job, 'failed')}>{l('模拟失败','Simulate failure')}</Button>
              <Button size="sm" variant="outline" onClick={() => cancel(job.id)}>{l('取消','Cancel')}</Button>
            </> : <Button size="sm" variant="ghost" onClick={() => { jobs.delete(job.id); publish(); }}>{l('移除记录','Dismiss')}</Button>}
          </div>
        </div>;
      })}
    </div>
  </div>;
}
