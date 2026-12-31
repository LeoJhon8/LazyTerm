import { useRef, useState } from 'react';
import { getFocusedSession } from '@/store/panes';
import { ConnectionPhase } from '@/components/terminal/ConnectionPhase';
import {
  ArrowRight, Check, ChevronDown, ChevronUp, FlaskConical, HardDrive,
  Layers, Monitor, Play, RotateCcw, TriangleAlert, X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useTabsStore } from '@/store/tabs';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { ScenePicker } from './ScenePicker';
import { WorkspaceScenes, type WorkspaceScene } from './WorkspaceScenes';
import { Operations, type OperationScene } from './operations/Operations';
import type { ActiveScene } from './scenes';
import { useReviewText } from './text';
import { useI18n } from '@/i18n';
import { APP_DISPLAY_NAME } from '@/lib/platform';
import { RemoteScenes, type RemoteScene } from './remote/RemoteScenes';
import { DeviceStage } from './edge/DeviceStage';
import { EdgeScenes, VaultHint } from './edge/Scenarios';
import { initialEdgeScene, leaveEdgeScene, type EdgeScene } from './edge';
import {
  identity, environments, loadWorkspace, supportsDevices,
  type Workspace, type Catalog, type SetupSelection, type DeviceSize,
} from './workspace';

type ReviewScene = EdgeScene | WorkspaceScene | OperationScene | RemoteScene;

function environmentName({ preview, environment }: Workspace, lang: 0 | 1) {
  return environments(preview).find(item => item.id === environment)?.name[lang] ?? environment;
}

interface ReviewProps {
  current: Workspace;
  catalog: Catalog;
}

function WorkspacePicker({ current, catalog, onClose, resize, deviceCount, selection }: ReviewProps & {
  onClose: () => void; resize: (size: DeviceSize) => void; deviceCount: number; selection?: Workspace;
}) {
  const lang = useI18n().locale === 'zh-CN' ? 0 : 1;
  const t = useReviewText();
  const [next, setNext] = useState(selection ?? current);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const count = useTabsStore(state => state.sessions.length);
  const transfer = useSftpPanelStore(state => state.transferActive);
  const mobile = next.platform !== 'desktop';
  const reloading = current.environment !== next.environment || current.preview !== next.preview || current.platform !== next.platform;
  const changed = reloading || (mobile && current.size !== next.size);
  const available = environments(next.preview, next.platform);
  const valid = available.some(item => item.id === next.environment);
  const label = (w: Workspace) => [
    w.preview ? identity(w.preview) : t('product'),
    t(w.platform),
    environmentName(w, lang),
  ].join(' / ');

  const apply = () => {
    if (!changed || !valid || loading) return;
    if (next.preview && !catalog.candidates.includes(next.preview)) {
      setError(true);
      return;
    }
    if (!reloading) {
      resize(next.size);
      onClose();
      return;
    }
    setLoading(true);
    try {
      loadWorkspace(next);
    } catch {
      setLoading(false);
      setError(true);
    }
  };

  return <>
    <div className="grid grid-cols-2 divide-x">
      <section className="space-y-2 p-4">
        <h3 className="px-2 text-xs font-medium text-muted-foreground">{t('mode')}</h3>
        {[null, ...catalog.candidates].map(preview => {
          const Icon = preview ? FlaskConical : Monitor;
          return <Button key={preview ? identity(preview) : 'product'} variant="choice" aria-pressed={next.preview === preview}
            disabled={loading} onClick={() => { setError(false); setNext({ ...next, preview, platform: supportsDevices(preview) ? next.platform : 'desktop' }); }}
            className="flex h-auto w-full items-start justify-start gap-3 whitespace-normal p-3 text-left">
            <Icon className="mt-0.5" aria-hidden />
            <span className="flex-1 space-y-1">
              <span className="flex items-center justify-between">
                {t(preview ? 'preview' : 'product')}
                {current.preview === preview && <Check className="text-primary" aria-label={t('current')} />}
              </span>
              {preview && <span className="block text-xs text-primary">{preview.title[lang]}<br /><span className="font-mono">{identity(preview)}</span></span>}
              <span className="block text-xs font-normal leading-5 text-muted-foreground">{preview
                ? <>{preview.scenarios[lang]}<br />{preview.limits[lang]}</>
                : t(mobile ? 'mobileDemoScope' : 'demoScope')}</span>
            </span>
          </Button>;
        })}
        {supportsDevices(next.preview) && <div className="space-y-2 border-t px-2 pt-3">
          <h3 className="text-xs font-medium text-muted-foreground">{t('platform')}</h3>
          <div className="flex flex-wrap gap-1" role="group" aria-label={t('platform')}>
            {(['desktop', 'android', 'ios'] as const).map(platform => <Button key={platform} variant="choice" size="sm"
              disabled={loading} aria-pressed={next.platform === platform} onClick={() => setNext({ ...next, platform })}>
              {t(platform)}
            </Button>)}
          </div>
          {mobile && <>
            <h3 className="text-xs font-medium text-muted-foreground">{t('size')}</h3>
            <div className="flex flex-wrap gap-1" role="group" aria-label={t('size')}>
              {(['portrait', 'landscape', 'tablet'] as const).map(size => <Button key={size} variant="choice" size="sm"
                disabled={loading} aria-pressed={next.size === size} onClick={() => setNext({ ...next, size })}>
                {t(size)}
              </Button>)}
            </div>
            <p className="text-xs leading-5 text-muted-foreground">{t('keepInput')}</p>
          </>}
        </div>}
        {import.meta.env.PROTOTYPE_REVIEW && !catalog.candidates.length && (
          <Button variant="choice" disabled className="w-full justify-start gap-3 p-3">
            <FlaskConical aria-hidden />{t('preview')}
          </Button>
        )}
        {import.meta.env.PROTOTYPE_REVIEW && (catalog.unavailable || !catalog.candidates.length) && (
          <p role="status" className="px-2 text-xs leading-5 text-muted-foreground">
            {t(catalog.unavailable ? 'catalogError' : 'noCandidates')}
          </p>
        )}
      </section>
      <section className="space-y-2 p-4">
        <h3 className="px-2 text-xs font-medium text-muted-foreground">{t(mobile ? 'mobileEnvironment' : 'environment')}</h3>
        {available.map(({ id: environment, name, detail }) => (
          <Button key={environment} variant="choice" aria-pressed={next.environment === environment}
            disabled={loading} onClick={() => setNext({ ...next, environment })}
            className="flex h-auto w-full flex-col items-stretch gap-1 whitespace-normal px-3 py-2 text-left">
            <span className="flex items-center justify-between">
              <span className="font-mono text-2xs text-muted-foreground">{environment}</span>
              {current.environment === environment && <Check className="text-primary" aria-label={t('current')} />}
            </span>
            {name[lang]}
            <span className="text-xs font-normal leading-5 text-muted-foreground">{detail[lang]}</span>
          </Button>
        ))}
      </section>
    </div>
    <footer className="sticky bottom-0 z-10 border-t bg-background px-5 py-4">
      {reloading && valid && <div role="status" className="mb-3 flex items-start gap-2 text-ui">
        <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">{label(current)}<ArrowRight size={14} />{label(next)}</p>
          <p className="text-muted-foreground">{t('loss')}</p>
        </div>
      </div>}
      {!valid && <p role="status" className="mb-2 text-xs text-warning">{t('chooseEnvironment')}</p>}
      {error && <p role="alert" className="text-error-foreground">{t('failed')}</p>}
      <div className="flex items-center gap-2">
        <span className="mr-auto text-xs text-muted-foreground">{t('sessions')} {current.platform === 'desktop' ? count : deviceCount}{transfer && ' · ' + t('transfer')}</span>
        <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>{t(changed ? 'cancel' : 'close')}</Button>
        <Button size="sm" onClick={apply} disabled={!changed || !valid || loading}>{t(loading ? 'switching' : changed && !reloading ? 'resize' : 'change')}</Button>
      </div>
    </footer>
  </>;
}

export function ReviewBar({ current: initial, catalog, initialSessionId }: ReviewProps & { initialSessionId?: string }) {
  const [current, setCurrent] = useState(initial);
  const [deviceCount, setDeviceCount] = useState(0);
  const resize = (size: DeviceSize) => setCurrent(previous => ({ ...previous, size }));
  const mobile = current.platform !== 'desktop';
  const [selection, setSelection] = useState<Workspace>();
  const t = useReviewText();
  const [open, setOpen] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);
  const sceneButton = useRef<HTMLButtonElement>(null);
  const focusAfterStart = useRef<string | undefined>(undefined);
  const [page, setPage] = useState('setup');
  const setup = (choice?: SetupSelection) => {
    setSelection(choice ? { ...current, ...choice } : undefined);
    setPage('setup');
    setOpen(true);
  };
  const [active, setActive] = useState<ActiveScene | ReviewScene | null>(() => initialEdgeScene(initial, initialSessionId));
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const language = useI18n().locale === 'zh-CN' ? 0 : 1;
  const session = useTabsStore(state => state.sessions.find(s => s.id === active?.sessionId));
  const panelTarget = useSftpPanelStore(state => state.targetNode?.id);
  const visible = active && (active.sessionId ? !!session : 'title' in active || panelTarget === active.panelId)
    ? active : null;
  const sceneLabel = !visible ? '' : visible.scene + ' · ' + ('title' in visible
    ? visible.title[language] : t(visible.scene) + ' · ' + visible.host);
  const scenePage = mobile || (visible && 'edge' in visible) ? 'edge'
    : visible && 'host' in visible ? 'ssh'
    : visible && 'remote' in visible ? 'remote'
    : visible ? ('operations' in visible ? 'operations' : 'workspace')
    : current.environment === 'ENV-05' || current.environment === 'ENV-07' ? 'edge'
    : current.environment === 'ENV-04' || current.environment === 'ENV-06' ? 'remote'
    : current.environment === 'ENV-03' ? 'operations' : 'workspace';
  const startScene = (result: ActiveScene | ReviewScene, next?: () => void) => {
    afterClose.current = next;
    focusAfterStart.current = next ? undefined : result.sessionId;
    setActive(result);
    setOpen(false);
  };

  return <>
    {current.environment === 'ENV-07' && <VaultHint />}
    {mobile && <DeviceStage current={current} resize={resize} onCount={setDeviceCount} setup={setup} />}
    <aside aria-label={t('control')} className="prototype-bar flex items-center gap-2 px-3 text-xs text-foreground">
    {!mobile && current.preview?.Control && <current.preview.Control />}
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" title={t('setup')} onClick={() => { setSelection(undefined); setPage('setup'); }} className="gap-2 px-2">
          <Layers className="text-primary" aria-hidden />
          <span className="font-semibold">{APP_DISPLAY_NAME}</span>
          {!current.preview && <span className="hidden text-muted-foreground xl:inline">{t('setup')}</span>}
          {open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
        </Button>
      </DialogTrigger>
      <span className="h-4 w-px bg-border" />
      <span className="shrink-0 font-medium text-primary">{t(current.preview ? 'preview' : 'product')}</span>
      {current.preview && <span className="shrink-0 font-mono text-2xs">{identity(current.preview)}</span>}
      <span title={environmentName(current, language)} className="shrink-0 text-muted-foreground">
        <span className="lg:hidden">{current.environment}</span>
        <span className="hidden lg:inline">{environmentName(current, language)}</span>
      </span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        {visible && <div role="status" className="flex min-w-0 items-center gap-1">
          <span className="truncate" title={sceneLabel}>{sceneLabel}</span>
          {session && <ConnectionPhase phase={session.connectionStatus.phase} />}
          <Button variant="ghost" size="icon-xs" aria-label={t('end')} title={t('end')} onClick={() => {
            if ('edge' in visible) leaveEdgeScene(visible);
            setActive(null);
          }}><X /></Button>
        </div>}
      </div>
      <Button ref={sceneButton} size="sm" className="h-7 max-lg:px-2" onClick={() => { setPage(scenePage); setOpen(true); }}>
        <Play aria-hidden />{t('scenes')}
      </Button>
      <span title={t('memory')} className="inline-flex shrink-0 items-center gap-1.5 text-muted-foreground">
        <HardDrive size={13} aria-hidden />
        <span className="hidden text-2xs xl:inline">{t('memory')}</span>
        <span className="text-2xs xl:hidden">{t('memoryShort')}</span>
      </span>
      {resetFailed && <span role="alert" className="text-error-foreground">{t('failed')}</span>}
      <Button variant="ghost" size="sm" onClick={() => {
        try { loadWorkspace(current); } catch { setResetFailed(true); }
      }}
        title={t('resetHint')} aria-label={t('resetHint')}><RotateCcw aria-hidden /><span className="hidden lg:inline">{t('reset')}</span></Button>
      <DialogContent className="prototype-console max-h-[95dvh] scroll-pb-40 overflow-y-auto max-w-[min(44rem,95vw)] gap-0 p-0" onCloseAutoFocus={event => {
        const next = afterClose.current;
        afterClose.current = undefined;
        if (next) {
          event.preventDefault();
          sceneButton.current?.focus();
          queueMicrotask(next);
          return;
        }
        const id = focusAfterStart.current;
        focusAfterStart.current = undefined;
        if (id && getFocusedSession()?.id === id) {
          const input = document.querySelector<HTMLElement>(
            '[data-view-type="terminal"][data-session-id="' + CSS.escape(id) + '"] .xterm-helper-textarea',
          );
          if (input) {
            event.preventDefault();
            input.focus({ preventScroll: true });
            return;
          }
        }
        if (page !== 'setup' && sceneButton.current) {
          event.preventDefault();
          sceneButton.current.focus();
        }
      }}>
        <DialogHeader className="border-b px-5 py-4 pr-12">
          <DialogTitle>{t('control')}</DialogTitle>
          <DialogDescription className="text-xs">{page === 'setup' ? t('memory') : t('sceneHint')}</DialogDescription>
        </DialogHeader>
        <Tabs value={page} onValueChange={page => { setSelection(undefined); setPage(page); }}>
          <div className="flex flex-wrap items-center gap-2 border-b px-5 py-2">
            <TabsList className="h-auto max-w-full flex-wrap justify-start">
              <TabsTrigger value="setup">{t('setup')}</TabsTrigger>
              <TabsTrigger value="edge">{t('edgeScenes')}</TabsTrigger>
              {!mobile && <>
                <TabsTrigger value="workspace">{t('workspaceScenes')}</TabsTrigger>
                <TabsTrigger value="ssh">{t('sshScenes')}</TabsTrigger>
                <TabsTrigger value="operations">{t('operationsScenes')}</TabsTrigger>
                <TabsTrigger value="remote">{t('remoteScenes')}</TabsTrigger>
              </>}
            </TabsList>
            {current.preview && <span className="ml-auto font-mono text-xs text-primary">{identity(current.preview)}</span>}
          </div>
          <TabsContent value="edge" className="mt-0">
            <EdgeScenes current={current} active={visible && 'edge' in visible ? visible.scene : undefined}
              setup={setup} onStart={startScene} />
          </TabsContent>
          <TabsContent value="remote" className="mt-0">
            <RemoteScenes environment={current.environment} active={visible && 'remote' in visible ? visible.scene : undefined} onStart={startScene} />
          </TabsContent>
          <TabsContent value="operations" className="mt-0"><Operations onStart={startScene} /></TabsContent>
          <TabsContent value="setup" className="mt-0">
            <WorkspacePicker current={current} catalog={catalog} resize={resize} deviceCount={deviceCount} selection={selection} onClose={() => setOpen(false)} />
          </TabsContent>
          <TabsContent value="workspace" className="mt-0">
            <WorkspaceScenes active={visible && 'title' in visible && !('operations' in visible) && !('remote' in visible) && !('edge' in visible) ? visible.scene : undefined} onStart={startScene} />
          </TabsContent>
          <TabsContent value="ssh" className="mt-0">
            <ScenePicker fresh={current.environment === 'ENV-01'} active={visible && 'host' in visible ? visible : null}
              onStart={startScene} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
    </aside>
  </>;
}
