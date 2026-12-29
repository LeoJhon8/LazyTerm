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
import { WorkspaceScenes } from './WorkspaceScenes';
import { review, type ReviewScene } from './runtime';
import type { ActiveScene } from './scenes';
import { useReviewText } from './text';
import { useI18n } from '@/i18n';
import { APP_DISPLAY_NAME } from '@/lib/platform';
import { identity, environments, loadWorkspace, type Workspace, type Catalog } from './workspace';

interface ReviewProps {
  current: Workspace;
  catalog: Catalog;
}

function WorkspacePicker({ current, catalog, onClose }: ReviewProps & { onClose: () => void }) {
  const lang = useI18n().locale === 'zh-CN' ? 0 : 1;
  const t = useReviewText();
  const [next, setNext] = useState(current);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const count = useTabsStore(state => state.sessions.length);
  const transfer = useSftpPanelStore(state => state.transferActive);
  const changed = current.environment !== next.environment || current.preview !== next.preview;
  const choices = next.preview?.extraEnvironment ? [...environments, next.preview.extraEnvironment] : [...environments];
  const supported = choices.some(value => value === next.environment);
  const label = (w: Workspace) => (w.preview ? identity(w.preview) : t('product')) + ' / ' +
    (w === next && !supported ? t('selectEnvironment') : t(w.environment));

  const apply = () => {
    if (!changed || loading || !supported) return;
    if (next.preview && !catalog.candidates.includes(next.preview)) {
      setError(true);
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
            disabled={loading} onClick={() => { setError(false); setNext({ ...next, preview }); }}
            className="flex h-auto w-full items-start justify-start gap-3 whitespace-normal p-3 text-left">
            <Icon className="mt-0.5" aria-hidden />
            <span className="flex-1 space-y-1">
              <span className="flex items-center justify-between">
                {t(preview ? 'preview' : 'product')}
                {current.preview === preview && <Check className="text-primary" aria-label={t('current')} />}
              </span>
              {preview && <span className="block text-xs text-primary">{preview.title[lang]}<br /><span className="font-mono">{identity(preview)}</span></span>}
              <span className="block text-xs font-normal leading-5 text-muted-foreground">{preview ? <>{preview.scenarios[lang]}<br />{preview.limits[lang]}</> : t('baseline')}</span>
            </span>
          </Button>;
        })}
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
        <h3 className="px-2 text-xs font-medium text-muted-foreground">{t('environment')}</h3>
        {choices.map(environment => (
          <Button key={environment} variant="choice" aria-pressed={next.environment === environment}
            disabled={loading} onClick={() => setNext({ ...next, environment })}
            className="flex h-auto w-full flex-col items-stretch gap-1 whitespace-normal p-3 text-left">
            <span className="flex items-center justify-between">
              <span className="font-mono text-2xs text-muted-foreground">{environment}</span>
              {current.environment === environment && <Check className="text-primary" aria-label={t('current')} />}
            </span>
            {t(environment)}
            <span className="text-xs font-normal leading-5 text-muted-foreground">{t(environment === 'ENV-01' ? 'empty' : environment === 'ENV-03' ? 'operations' : 'daily')}</span>
          </Button>
        ))}
      </section>
    </div>
    <footer className="border-t bg-muted/25 px-5 py-4">
      {changed && <div role="status" className="mb-3 flex items-start gap-2 text-ui">
        <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warning" aria-hidden />
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">{label(current)}<ArrowRight size={14} />{label(next)}</p>
          <p className="text-muted-foreground">{t('loss')}</p>
        </div>
      </div>}
      {error && <p role="alert" className="text-error-foreground">{t('failed')}</p>}
      <div className="flex items-center gap-2">
        <span className="mr-auto text-xs text-muted-foreground">{t('sessions')} {count}{transfer && ' · ' + t('transfer')}</span>
        <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>{t(changed ? 'cancel' : 'close')}</Button>
        <Button size="sm" onClick={apply} disabled={!changed || loading || !supported}>{t(loading ? 'switching' : 'change')}</Button>
      </div>
    </footer>
  </>;
}

export function ReviewBar({ current, catalog }: ReviewProps) {
  const t = useReviewText();
  const [open, setOpen] = useState(false);
  const [resetFailed, setResetFailed] = useState(false);
  const sceneButton = useRef<HTMLButtonElement>(null);
  const focusAfterStart = useRef<string | undefined>(undefined);
  const [page, setPage] = useState('setup');
  const Panel = review.Panel;
  const [active, setActive] = useState<ActiveScene | ReviewScene | null>(null);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const language = useI18n().locale === 'zh-CN' ? 0 : 1;
  const session = useTabsStore(state => state.sessions.find(s => s.id === active?.sessionId));
  const panelTarget = useSftpPanelStore(state => state.targetNode?.id);
  const visible = active && (active.sessionId ? !!session : 'title' in active || panelTarget === active.panelId)
    ? active : null;
  const sceneLabel = !visible ? '' : visible.scene + ' · ' + ('title' in visible
    ? visible.title[language] : t(visible.scene) + ' · ' + visible.host);
  const startScene = (result: ActiveScene | ReviewScene, next?: () => void) => {
    afterClose.current = next;
    focusAfterStart.current = next ? undefined : result.sessionId;
    setActive(result);
    setOpen(false);
  };

  return <aside aria-label={t('control')} className="prototype-bar flex items-center gap-2 px-3 text-xs text-foreground">
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" title={t('setup')} onClick={() => setPage('setup')} className="gap-2 px-2">
          <Layers className="text-primary" aria-hidden />
          <span className="font-semibold">{APP_DISPLAY_NAME}</span>
          {!current.preview && <span className="hidden text-muted-foreground xl:inline">{t('setup')}</span>}
          {open ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
        </Button>
      </DialogTrigger>
      <span className="h-4 w-px bg-border" />
      <span className="shrink-0 font-medium text-primary">{t(current.preview ? 'preview' : 'product')}</span>
      {current.preview && <span className="shrink-0 font-mono text-2xs">{identity(current.preview)}</span>}
      <span title={t(current.environment)} className="shrink-0 text-muted-foreground">
        <span className="lg:hidden">{current.environment}</span>
        <span className="hidden lg:inline">{t(current.environment)}</span>
      </span>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-1">
        {visible && <div role="status" className="flex min-w-0 items-center gap-1">
          <span className="truncate" title={sceneLabel}>{sceneLabel}</span>
          {session && <ConnectionPhase phase={session.connectionStatus.phase} />}
          <Button variant="ghost" size="icon-xs" aria-label={t('end')} title={t('end')} onClick={() => setActive(null)}><X /></Button>
        </div>}
      </div>
      <Button ref={sceneButton} size="sm" className="h-7 max-lg:px-2" onClick={() => { setPage(Panel ? 'candidate' : visible && 'host' in visible ? 'ssh' : 'workspace'); setOpen(true); }}>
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
      <DialogContent className="prototype-console max-h-[95dvh] overflow-y-auto max-w-[min(44rem,95vw)] gap-0 p-0" onCloseAutoFocus={event => {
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
        <Tabs value={page} onValueChange={setPage}>
          <div className="flex flex-wrap items-center gap-2 border-b px-5 py-2">
            <TabsList>
              <TabsTrigger value="setup">{t('setup')}</TabsTrigger>
              <TabsTrigger value="workspace">{t('workspaceScenes')}</TabsTrigger>
              <TabsTrigger value="ssh">{t('sshScenes')}</TabsTrigger>
              {Panel && <TabsTrigger value="candidate">{current.preview?.title[language]}</TabsTrigger>}
            </TabsList>
            {current.preview && <span className="ml-auto font-mono text-xs text-primary">{identity(current.preview)}</span>}
          </div>
          {Panel && <TabsContent value="candidate" className="mt-0"><Panel onStart={startScene} /></TabsContent>}
          <TabsContent value="setup" className="mt-0">
            <WorkspacePicker current={current} catalog={catalog} onClose={() => setOpen(false)} />
          </TabsContent>
          <TabsContent value="workspace" className="mt-0">
            <WorkspaceScenes active={visible && 'title' in visible ? visible.scene : undefined} onStart={startScene} />
          </TabsContent>
          <TabsContent value="ssh" className="mt-0">
            <ScenePicker fresh={current.environment === 'ENV-01'} active={visible && 'host' in visible ? visible : null}
              onStart={startScene} />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  </aside>;
}
