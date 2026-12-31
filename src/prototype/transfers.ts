import { create } from 'zustand';
import { useSftpPanelStore, type SftpPanelMode } from '@/store/sftp-panel';
import { useSftpPrompts } from '@/store/sftp-transfer';
import { useNotificationsStore } from '@/store/notifications';
import { getCurrentLocale } from '@/i18n';
import { filesFor, normalizePath, type PrototypeFile } from './filesystem';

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
export const useQueue = create(() => ({ rows: [] as Job[], revision: 0 }));
export const useRevision = () => useQueue(s => s.revision);
export const active = (job: Job) => job.state === 'running' || job.state === 'waiting';
export const progress = (job: Job) => Math.floor(((job.done + job.skipped) * 100 + job.percent) / job.items.length);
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
  job.request = undefined;
  job.conflict = undefined;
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
      const requestId = crypto.randomUUID();
      job.request = requestId;
      job.conflict = current;
      job.state = 'waiting';
      useSftpPrompts.setState(s => ({ requests: [...s.requests, {
        transferId: job.id, requestId, host: job.host, kind: job.mode,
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

export function resolveConflict(id: string, request: string, overwrite: boolean) {
  const job = jobs.get(id);
  if (!job || job.request !== request || job.state !== 'waiting') return;
  window.clearTimeout(job.timer);
  const item = job.items[job.done + job.skipped];
  if (overwrite && job.mode === 'download' && downloads.get(item.local) !== job.conflict) return finish(job, 'failed');
  if (overwrite) commit(job, item);
  else { job.skipped++; advance(job); }
}
export function cancelTransfer(id: string) {
  const job = jobs.get(id);
  if (job) finish(job, 'cancelled');
}

export function dismiss(job: Job) {
  if (active(job)) return;
  jobs.delete(job.id);
  publish();
}

export function fail(job: Job) {
  finish(job, 'failed');
}

export function enqueue(host: string, mode: SftpPanelMode, path: string, selected: string[]) {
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
  return job;
}
