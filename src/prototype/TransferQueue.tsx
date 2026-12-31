import { Button } from '@/components/ui/button';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { active, cancelTransfer, dismiss, enqueue, fail, progress, useQueue } from './transfers';
import { useI18n } from '@/i18n';

export function TransferQueue({ host, path, selected, unavailable }: {
  host: string; path: string; selected: string[]; unavailable: boolean;
}) {
  const mode = useSftpPanelStore(s => s.mode);
  const rows = useQueue(s => s.rows).filter(job => job.host === host);
  const { locale } = useI18n();
  const l = (zh: string, en: string) => locale === 'zh-CN' ? zh : en;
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
              <Button size="sm" variant="ghost" onClick={() => fail(job)}>{l('模拟失败','Simulate failure')}</Button>
              <Button size="sm" variant="outline" onClick={() => cancelTransfer(job.id)}>{l('取消','Cancel')}</Button>
            </> : <Button size="sm" variant="ghost" onClick={() => dismiss(job)}>{l('移除记录','Dismiss')}</Button>}
          </div>
        </div>;
      })}
    </div>
  </div>;
}
