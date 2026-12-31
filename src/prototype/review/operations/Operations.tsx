import { useState } from 'react';
import { Files, KeyRound, Network, PanelsTopLeft, Vault } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { useSettingsStore } from '@/store/settings';
import { useI18n } from '@/i18n';
import { runScene } from '../scenes';
import { Login, Routes } from './Login';
import { Background } from './Background';
import { Data } from './Data';
import { type Start, useLabel } from './controls';

function FileGuide({ start }: { start: Start }) {
  const l = useLabel();
  const active = useSftpPanelStore(state => state.transferActive);
  return <>
    <p>{l('在 web.demo 双击 uploads，连续上传两组样例。可逐文件覆盖或跳过，也可让其中一个任务失败或取消。折叠侧栏时任务继续。', 'Open uploads on web.demo and upload two batches. Overwrite or skip individual files, fail or cancel a task, or collapse the sidebar while running.')}</p>
    <code className="rounded-md bg-muted p-3 text-xs">ls ~/uploads<br />cat ~/uploads/sample-upload.txt</code>
    <p className="text-muted-foreground">{l('在同主机终端核对完成项。切换下载，多选 logs 内的文件。empty 是空目录。所有文件仅在内存中。', 'Verify completed files in the matching terminal. Switch to downloads and select files in logs. Try the empty directory. All files stay in memory.')}</p>
    <Button size="sm" className="self-start" onClick={() => {
      if (active) {
        useSettingsStore.getState().setSettings({ viewMode: 'normal' });
        useSftpPanelStore.getState().setVisibility('expanded');
      } else runScene('SC-04', '', 'web.demo');
      start();
    }}>{active ? l('查看当前任务', 'View active transfers') : l('打开 web.demo 侧栏', 'Open web.demo sidebar')}</Button>
  </>;
}

const pages = [
  { scene: 'SC-11', icon: KeyRound, title: ['登录与信任', 'Login & trust'], Body: Login },
  { scene: 'SC-12', icon: Network, title: ['代理与跳板', 'Proxy & jump'], Body: Routes },
  { scene: 'SC-13', icon: PanelsTopLeft, title: ['后台会话', 'Background sessions'], Body: Background },
  { scene: 'SC-14', icon: Files, title: ['并行传输', 'Transfers'], Body: FileGuide },
  { scene: 'SC-15', icon: Vault, title: ['凭据与数据', 'Vault & data'], Body: Data },
] as const;
export type OperationScene = Pick<typeof pages[number], 'scene' | 'title'> & { operations: true; sessionId?: string };
interface OperationsProps {
  onStart: (scene: OperationScene, afterClose?: () => void) => void;
}
let last: typeof pages[number] = pages[0];

export function Operations({ onStart }: OperationsProps) {
  const [page, setPage] = useState(last);
  const lang = useI18n().locale === 'zh-CN' ? 0 : 1;
  const l = useLabel();
  return <div className="grid grid-cols-[13rem_minmax(0,1fr)] divide-x">
    <nav className="space-y-1 p-3" aria-label={l('运维与数据', 'Operations & data')}>
      {pages.map(p => <Button key={p.scene} variant="choice" aria-pressed={page === p}
        className="h-auto w-full justify-start gap-3 whitespace-normal px-3 py-2 text-left"
        onClick={() => { last = p; setPage(p); }}>
        <p.icon aria-hidden />
        <span><span className="block font-mono text-2xs text-muted-foreground">{p.scene}</span>{p.title[lang]}</span>
      </Button>)}
    </nav>
    <section className="prototype-detail flex min-w-0 flex-col gap-3 p-5 text-ui">
      <div className="flex items-center gap-2 font-mono text-xs text-primary"><page.icon size={16} />{page.scene}</div>
      <h3 className="text-base font-semibold">{page.title[lang]}</h3>
      <page.Body start={(afterClose, sessionId) => onStart({ operations: true, scene: page.scene, title: page.title, sessionId }, afterClose)} />
    </section>
  </div>;
}
