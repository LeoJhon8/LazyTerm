import { create } from 'zustand';
import { CloudDownload, RefreshCw } from 'lucide-react';
import { AppLogo } from '@/components/layout/AppLogo';
import { SettingsSection } from '@/components/settings/SettingsSection';
import { Button } from '@/components/ui/button';
import { FeedbackText, type Feedback } from '@/components/ui/feedback';
import { useI18n } from '@/i18n';
import { APP_DISPLAY_NAME } from '@/lib/platform';

type Phase = 'idle' | 'checking' | 'available' | 'failed' | 'downloading' | 'cancelled' | 'ready';
const useUpdate = create<{ phase: Phase; progress: number }>(() => ({ phase: 'idle', progress: 0 }));
const messages = {
  idle: ['仅演示更新流程，不联网、不写文件、不安装。', 'Simulation only. No network, files or installation.'],
  checking: ['正在检查示例版本…', 'Checking the sample release…'],
  available: ['发现新版本 · 2.1（模拟）', 'New version available · 2.1 (simulated)'],
  failed: ['模拟检查失败，点击「重试」恢复。', 'Simulated check failed. Retry to recover.'],
  downloading: ['正在模拟下载…', 'Simulating download…'],
  cancelled: ['已取消，未保留临时文件。', 'Cancelled. No temporary file was kept.'],
  ready: ['模拟下载完成，未安装。', 'Simulated download complete. Nothing installed.'],
} as const;
const tones: Record<Phase, Feedback['type']> = {
  idle: 'info', checking: 'info', failed: 'error', available: 'info',
  downloading: 'info', cancelled: 'info', ready: 'success',
};

// Keep progress across navigation. Only one task may own the timer.
let timer: number | undefined;
function check(fail: boolean) {
  if (timer !== undefined) return;
  useUpdate.setState({ phase: 'checking', progress: 0 });
  timer = window.setTimeout(() => {
    timer = undefined;
    useUpdate.setState({ phase: fail ? 'failed' : 'available' });
  }, 850);
}

function download() {
  if (timer !== undefined) return;
  useUpdate.setState({ phase: 'downloading', progress: 0 });
  timer = window.setInterval(() => {
    const progress = useUpdate.getState().progress + 2;
    if (progress === 100) {
      window.clearInterval(timer);
      timer = undefined;
      useUpdate.setState({ phase: 'ready', progress });
    } else useUpdate.setState({ progress });
  }, 200);
}

function cancel() {
  if (useUpdate.getState().phase !== 'downloading') return;
  window.clearInterval(timer);
  timer = undefined;
  useUpdate.setState({ phase: 'cancelled', progress: 0 });
}

export function AboutSettings() {
  const lang = useI18n().locale === 'zh-CN' ? 0 : 1;
  const { phase, progress } = useUpdate();
  const busy = phase === 'checking' || phase === 'downloading';
  const zh = lang === 0;
  return <SettingsSection title={zh ? '关于与更新 · 模拟' : 'About & updates · Simulation'}>
    <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="app-brand text-base font-semibold"><AppLogo variant="about" />{APP_DISPLAY_NAME}</div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={busy} onClick={() => check(true)}>
          {zh ? '模拟检查失败' : 'Simulate failed check'}
        </Button>
        <Button size="sm" disabled={busy} onClick={() => check(false)}>
          {phase === 'checking' ? <RefreshCw className="motion-safe:animate-spin" /> : <CloudDownload />}
          {phase === 'failed' ? (zh ? '重试' : 'Retry') : (zh ? '检查更新' : 'Check for updates')}
        </Button>
      </div>
    </div>
    <div className="space-y-3 px-4 py-3 text-ui">
      <p className="text-muted-foreground">{messages.idle[lang]}</p>
      {phase !== 'idle' && <FeedbackText result={{ type: tones[phase], text: messages[phase][lang] }} />}
      {(phase === 'available' || phase === 'cancelled') &&
        <Button size="sm" onClick={download}>{zh ? '模拟下载' : 'Simulate download'}</Button>}
      {phase === 'downloading' && <div className="flex items-center gap-3">
        <progress className="h-2 min-w-0 flex-1 accent-primary" value={progress} max={100}
          aria-label={messages.downloading[lang]} />
        <span className="font-mono">{progress}%</span>
        <Button variant="outline" size="sm" onClick={cancel}>{zh ? '取消下载' : 'Cancel download'}</Button>
      </div>}
    </div>
  </SettingsSection>;
}
