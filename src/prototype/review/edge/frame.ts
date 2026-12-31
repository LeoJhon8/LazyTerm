import { prepareStores, type Environment } from '../workspace';
import { device, IS_IOS } from '../device-platform';

export async function startDevice(frame: HTMLIFrameElement, environment: Environment) {
  if (device !== 'ios' && device !== 'android') throw new Error('Unavailable mobile viewport');
  if (IS_IOS) {
    document.documentElement.classList.add('ios');
    const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (viewport) viewport.content += ', viewport-fit=cover';
  }
  await prepareStores(environment);
  const toggleKeyboard = (event: MouseEvent) => {
    if (event.target instanceof Element && event.target.closest('.mobile-tabbar [data-keyboard-visible]')) {
      frame.dispatchEvent(new Event('device-keyboard'));
    }
  };
  await import('../../../main');
  const { useTabsStore } = await import('@/store/tabs');
  const { useSettingsStore } = await import('@/store/settings');
  if (device === 'android') document.addEventListener('click', toggleKeyboard);
  const sync = () => {
    frame.dataset.sessions = String(useTabsStore.getState().sessions.length);
    frame.dataset.language = useSettingsStore.getState().language;
  };
  const unsubscribeTabs = useTabsStore.subscribe((next, previous) => {
    if (next.sessions.length !== previous.sessions.length) sync();
  });
  const unsubscribeSettings = useSettingsStore.subscribe((next, previous) => {
    if (next.language !== previous.language) sync();
  });
  sync();
  // Importing the React entry schedules a render. Wait for the actual
  // mobile shell before enabling the outer keyboard and Back controls.
  const root = document.getElementById('root')!;
  const ready = () => {
    if (!root.querySelector('.mobile-app-shell')) return;
    mounted.disconnect();
    frame.dataset.state = 'ready';
  };
  const mounted = new MutationObserver(ready);
  mounted.observe(root, { childList: true, subtree: true });
  ready();
  window.addEventListener('pagehide', () => {
    document.removeEventListener('click', toggleKeyboard);
    unsubscribeTabs();
    unsubscribeSettings();
    mounted.disconnect();
  }, { once: true });
}
