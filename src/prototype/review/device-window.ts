import { window as nativeWindow } from '@tauri-apps/api';
import { device } from './device-platform';

function unavailable(): never {
  throw new Error('Native window operations are unavailable in device previews.');
}

export const currentMonitor = device ? unavailable : nativeWindow.currentMonitor;
export const primaryMonitor = device ? unavailable : nativeWindow.primaryMonitor;

type HostWindow = Pick<nativeWindow.Window, 'onResized' | 'onMoved' | 'onDragDropEvent' | 'startDragging'
  | 'minimize' | 'close' | 'toggleMaximize' | 'isMaximized' | 'innerPosition'>;

// Desktop title bars resolve their window during module evaluation even
// when unmounted. An embedded mobile document has no native window.
export function getCurrentWindow(): HostWindow {
  if (!device) return nativeWindow.getCurrentWindow();
  return {
    onResized: async () => () => {},
    onMoved: async () => () => {},
    onDragDropEvent: unavailable,
    startDragging: unavailable,
    minimize: unavailable,
    close: unavailable,
    toggleMaximize: unavailable,
    isMaximized: unavailable,
    innerPosition: unavailable,
  };
}
