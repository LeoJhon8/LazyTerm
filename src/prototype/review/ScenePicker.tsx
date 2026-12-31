import { useState } from 'react';
import { ArrowRight, FolderSync, ShieldX, Terminal, Unplug } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useTabsStore } from '@/store/tabs';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { fileHosts, runScene, scenes, type ActiveScene, type Scene } from './scenes';
import { useReviewText } from './text';

const actions = {
  'SC-01': { icon: Terminal, hint: 'connectedHint', action: 'connect' },
  'SC-02': { icon: ShieldX, hint: 'rejectedHint', action: 'connect' },
  'SC-03': { icon: Unplug, hint: 'dropHint', action: 'disconnect' },
  'SC-04': { icon: FolderSync, hint: 'fileHint', action: 'openFiles' },
} as const;

interface ScenePickerProps {
  fresh: boolean;
  active: ActiveScene | null;
  onStart: (scene: ActiveScene) => void;
}

export function ScenePicker({ fresh, active, onStart }: ScenePickerProps) {
  const t = useReviewText();
  const [scene, setScene] = useState<Scene>(active?.scene ?? 'SC-01');
  const [targetId, setTargetId] = useState('');
  const [fileHost, setFileHost] = useState<string>(fileHosts[0]);
  const [error, setError] = useState(false);
  const sessions = useTabsStore(state => state.sessions);
  const transfer = useSftpPanelStore(state => state.transferActive);
  const targets = sessions.filter(s => s.type === 'ssh' && s.connectionStatus.phase === 'connected');
  const selected = targets.find(s => s.id === targetId);
  const { hint, action, icon: Icon } = actions[scene];
  const reason = fresh && scene !== 'SC-03' ? t('requiresSampleHosts')
    : scene === 'SC-03' && !targets.length ? t('noTarget')
    : scene === 'SC-04' && transfer ? t('busy') : null;

  const start = () => {
    try {
      const result = runScene(scene, targetId, fileHost);
      if (result) return onStart(result);
    } catch {
      // The current workspace stays available for another selection.
    }
    setError(true);
  };

  return <div className="grid grid-cols-[14rem_minmax(0,1fr)] divide-x">
    <nav className="space-y-1 p-3" aria-label={t('sshScenes')}>
      {scenes.map(id => {
        const Glyph = actions[id].icon;
        return <Button key={id} variant="choice" aria-pressed={scene === id}
          className="h-auto w-full justify-start gap-3 whitespace-normal px-3 py-2.5 text-left"
          onClick={() => { setScene(id); setError(false); }}>
          <Glyph aria-hidden />
          <span>
            <span className="block font-mono text-2xs text-muted-foreground">{id}</span>
            <span className="text-ui">{t(id)}</span>
          </span>
        </Button>;
      })}
    </nav>
    <div className="prototype-detail flex min-h-72 flex-col gap-3 p-5">
      <div className="flex items-center gap-2 text-xs font-medium text-primary">
        <Icon size={16} aria-hidden />{t(scene === 'SC-04' ? 'files' : 'ssh')}
      </div>
      <h3 className="text-base font-semibold">{t(scene)}</h3>
      {scene === 'SC-03' ? (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{selected ? t('interruption') : t('targetHint')}</p>
          <Select value={selected?.id ?? ''} onValueChange={id => { setTargetId(id); setError(false); }}>
            <SelectTrigger aria-label={t('target')} disabled={!targets.length}>
              <SelectValue placeholder={t('pick')} />
            </SelectTrigger>
            <SelectContent>
              {targets.map(s => <SelectItem key={s.id} value={s.id}>
                {s.id.slice(-5)} · {s.title}{s.host && s.title !== s.host ? ' · ' + s.host : ''}
              </SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : scene === 'SC-04' ? (
        <Select value={fileHost} onValueChange={setFileHost}>
          <SelectTrigger aria-label={t('host')} disabled={!!reason}><SelectValue /></SelectTrigger>
          <SelectContent>
            {fileHosts.map(host => <SelectItem key={host} value={host}>{host}</SelectItem>)}
          </SelectContent>
        </Select>
      ) : (
        <code className="self-start rounded bg-muted px-2 py-1 text-ui">
          {scene === 'SC-01' ? 'web.demo' : 'auth-failed.demo'}
        </code>
      )}
      <div className="space-y-1 text-ui text-muted-foreground">
        <p>{t(hint)}</p>
        {scene === 'SC-04' && <p>{t('virtual')}</p>}
      </div>
      {reason && <p role="status" className="text-ui">{reason}</p>}
      {error && <p role="alert" className="text-ui text-error-foreground">{t('failed')}</p>}
      <Button className="mt-auto self-end" size="sm" onClick={start}
        disabled={!!reason || (scene === 'SC-03' && !selected)}>
        {t(action)}<ArrowRight aria-hidden />
      </Button>
    </div>
  </div>;
}
