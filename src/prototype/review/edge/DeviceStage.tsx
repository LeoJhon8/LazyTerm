import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { ArrowLeft, Keyboard, Minus, Settings2, Smartphone, Square, Tablet, X } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { Button } from '@/components/ui/button';
import { useSettingsStore } from '@/store/settings';
import { useLabel } from '../operations/controls';
import { useReviewText } from '../text';
import { identity, type DeviceSize, type Workspace } from '../workspace';

const sizes = {
  portrait: [390, 844, 274],
  landscape: [844, 390, 144],
  tablet: [820, 1024, 320],
} as const;

interface Props {
  current: Workspace;
  resize: (size: DeviceSize) => void;
  onCount: (count: number) => void;
  setup: () => void;
}

export function DeviceStage({ current, resize, onCount, setup }: Props) {
  const t = useReviewText();
  const l = useLabel();
  const area = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLIFrameElement>(null);
  const [scale, setScale] = useState(1);
  const [keyboard, setKeyboard] = useState(false);
  const [atRoot, setAtRoot] = useState(false);
  const [status, setStatus] = useState('loading');
  const [width, height, inset] = sizes[current.size];
  const ready = status === 'ready';
  const android = current.platform === 'android';

  // Preserve the same document and its focus, stores and terminal drafts.
  // Only the viewport changes. The outer scale fits the desktop window.
  useLayoutEffect(() => {
    const element = area.current!;
    const fit = () => setScale(Math.max(0.1, Math.min(1,
      (element.clientWidth - 44) / width, (element.clientHeight - 44) / height)));
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    fit();
    return () => observer.disconnect();
  }, [height, width]);

  useEffect(() => {
    const frame = screen.current!;
    const sync = () => {
      const data = frame.dataset;
      setStatus(data.state ?? 'loading');
      onCount(Number(data.sessions ?? 0));
      if (data.language !== useSettingsStore.getState().language &&
          (data.language === 'system' || data.language === 'zh-CN' || data.language === 'en-US')) {
        useSettingsStore.setState({ language: data.language });
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(frame, { attributes: true, attributeFilter: ['data-state', 'data-sessions', 'data-language'] });
    sync();
    const timeout = window.setTimeout(() => {
      if (!frame.dataset.state) setStatus('failed');
    }, 20000);
    return () => { observer.disconnect(); window.clearTimeout(timeout); };
  }, [onCount]);

  // The shell owns appearance settings. Mirror its color tokens on the
  // desktop controls without importing mobile layout or viewport offsets.
  useEffect(() => {
    if (!ready) return;
    const source = screen.current?.contentDocument?.documentElement;
    if (!source) return;
    const host = document.documentElement;
    const colors = ['background', 'foreground', 'card', 'card-foreground', 'popover', 'popover-foreground',
      'primary', 'primary-foreground', 'secondary', 'secondary-foreground', 'muted', 'muted-foreground',
      'accent', 'accent-foreground', 'border', 'input', 'ring', 'titlebar-surface'];
    const apply = () => {
      host.classList.toggle('dark', source.classList.contains('dark'));
      for (const key of colors) {
        const name = '--' + key;
        const value = source.style.getPropertyValue(name);
        if (value) host.style.setProperty(name, value);
        else host.style.removeProperty(name);
      }
    };
    const observer = new MutationObserver(apply);
    observer.observe(source, { attributes: true, attributeFilter: ['class', 'style'] });
    apply();
    return () => observer.disconnect();
  }, [ready]);

  useEffect(() => {
    if (!ready || !android) return;
    const frame = screen.current!;
    const toggle = () => setKeyboard(value => !value);
    frame.addEventListener('device-keyboard', toggle);
    return () => frame.removeEventListener('device-keyboard', toggle);
  }, [android, ready]);

  useEffect(() => {
    if (ready && android) screen.current?.contentWindow?.dispatchEvent(
      new CustomEvent('lazy-term-ime-visibility', { detail: keyboard }));
  }, [android, ready, keyboard]);

  const keepDeviceFocus = (event: MouseEvent) => {
    if (document.activeElement === screen.current) event.preventDefault();
  };
  const back = () => {
    if (keyboard) return setKeyboard(false);
    const result = screen.current?.contentWindow?.__lazyTermHandleAndroidBack?.();
    screen.current?.focus();
    setAtRoot(result === 'root');
  };

  return <main className="fixed inset-x-0 top-0 bottom-[38px] flex flex-col bg-muted/40 text-foreground">
    <header data-tauri-drag-region className="flex h-10 shrink-0 items-center gap-3 border-b bg-background pl-4 text-xs">
      <span className="pointer-events-none font-mono text-primary">SC-20</span>
      <strong className="pointer-events-none">{t(current.platform)}</strong>
      <span className="pointer-events-none font-mono text-muted-foreground">{width} × {height} · {Math.round(scale * 100)}%</span>
      <span role="status" className="pointer-events-none text-muted-foreground">
        {status === 'loading' ? l('正在载入移动界面…', 'Loading mobile UI…')
          : atRoot ? l('已在首页，保留预览。', 'At root. Preview stays open.') : ''}
      </span>
      <div className="ml-auto flex items-center">
        <Button variant="ghost" size="icon" aria-label={l('最小化', 'Minimize')} onClick={() => void getCurrentWindow().minimize()}><Minus /></Button>
        <Button variant="ghost" size="icon" aria-label={l('最大化或还原', 'Maximize or restore')} onClick={() => void getCurrentWindow().toggleMaximize()}><Square /></Button>
        <Button variant="ghost" size="icon" aria-label={l('关闭窗口', 'Close window')} onClick={() => void getCurrentWindow().close()}><X /></Button>
      </div>
    </header>
    <div className="flex flex-wrap items-center justify-center gap-2 border-b bg-background py-2">
      <div className="flex items-center gap-1 rounded-lg border p-0.5" role="group" aria-label={t('size')}>
        {(['portrait', 'landscape', 'tablet'] as const).map(size => <Button key={size} variant="choice" size="sm"
          aria-pressed={current.size === size} onMouseDown={keepDeviceFocus} onClick={() => resize(size)}>
          {size === 'tablet' ? <Tablet /> : <Smartphone className={size === 'landscape' ? 'rotate-90' : ''} />}{t(size)}
        </Button>)}
      </div>
      <Button size="sm" variant="choice" aria-pressed={keyboard} disabled={!ready} onMouseDown={keepDeviceFocus}
        onClick={() => { setKeyboard(!keyboard); setAtRoot(false); }}>
        <Keyboard />{l('键盘占位', 'Keyboard inset')}
      </Button>
      {android && <Button variant="outline" size="sm" disabled={!ready} onClick={back}><ArrowLeft />{l('返回', 'Back')}</Button>}
      <Button variant="ghost" size="sm" onClick={setup}><Settings2 />{t('setup')}</Button>
    </div>
    <div ref={area} className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden">
      <div className="flex shrink-0 flex-col overflow-hidden rounded-2xl bg-background shadow-xl ring-[7px] ring-foreground/80"
        style={{ width, height, transform: 'scale(' + scale + ')' }}>
        <iframe ref={screen} src="./index.html" title={t(current.platform) + ' · ' + l('移动界面', 'Mobile UI')}
          data-lazy-device={current.platform} data-revision={current.preview ? identity(current.preview) : undefined} data-environment={current.environment}
          className="block min-h-0 w-full flex-1 border-0" onFocus={() => setAtRoot(false)} />
        {keyboard && <div className="flex shrink-0 flex-col items-center justify-center gap-3 border-t bg-muted text-sm text-muted-foreground"
          style={{ height: inset }}>
          <Keyboard size={36} />
          {l('键盘占位 · 请用电脑键盘输入', 'Simulated inset · Use your hardware keyboard')}
          <Button variant="outline" size="sm" onClick={() => setKeyboard(false)}>{l('收起键盘', 'Hide keyboard')}</Button>
        </div>}
      </div>
      {status === 'failed' && <div role="alert" className="absolute inset-0 grid place-content-center gap-3 bg-background text-sm">
        {l('移动界面载入失败，请重置重试或切换环境。', 'Mobile UI failed to load. Reset to retry or switch environments.')}
        <Button onClick={setup}>{t('setup')}</Button>
      </div>}
    </div>
  </main>;
}
