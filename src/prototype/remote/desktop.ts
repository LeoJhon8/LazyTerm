import { RDP_SCANCODE_MAP, VNC_KEYSYM_MAP } from '@/components/terminal/BaseGraphicSessionView';
import { getCurrentLocale } from '@/i18n';
import type {
  IRdpConnector, IVncConnector, RdpAction, RdpFramePayload, RdpKeyboardPayload, RdpPointerPayload,
  VncKeyboardPayload, VncKeySequencePayload, VncPointerPayload,
} from '@/types/terminal';
import { SimulatedConnection } from './connection';
import { drawScreen, type ScreenState } from './screen';

function keyName(code: number, rdp: boolean) {
  const map = rdp ? RDP_SCANCODE_MAP : VNC_KEYSYM_MAP;
  const key = Object.keys(map).find(name => map[name] === code);
  if (!key && !rdp && code >= 32 && code < 0xff00) return String.fromCodePoint(code);
  if (!rdp && code >= 0x01000100 && code <= 0x0110ffff) return String.fromCodePoint(code - 0x01000000);
  if (code === 0xff61) return 'PrintScreen';
  return key?.replace(/^(Key|Digit)/, '').replace(/^(Control|Meta|Alt|Shift)(Left|Right)$/, '$1')
    .replace('Control', 'Ctrl').replace('Meta', 'Win') ?? '0x' + code.toString(16);
}

abstract class Desktop extends SimulatedConnection {
  private canvas = document.createElement('canvas');
  private receive?: (frame: RdpFramePayload) => void;
  private timer?: number;
  private full = true;
  private modifiers = new Set<string>();
  protected state: ScreenState = { width: 1024, height: 640, typed: '', event: '', pointer: '', refreshes: 0 };

  async onFrame(handler: (frame: RdpFramePayload) => void) {
    this.receive = handler;
    this.full = true;
    this.paint();
  }

  getFrameSize() {
    return this.isConnected ? { width: this.state.width, height: this.state.height } : null;
  }

  protected ready() { this.paint(true); }

  protected paint(full = false) {
    this.full ||= full;
    if (!this.isConnected || !this.receive || this.timer !== undefined) return;
    this.timer = window.setTimeout(() => {
      this.timer = undefined;
      if (!this.isConnected || !this.receive) return;
      const frame = drawScreen(this.canvas, this.protocol === 'rdp', this.target, this.state, this.full);
      this.full = false;
      this.receive(frame);
    }, 32);
  }

  requestFrame() {
    this.state.refreshes++;
    this.paint(true);
  }

  protected resizeScreen(width: number, height: number, force = false) {
    const w = Math.min(2560, Math.max(320, Math.round(width)));
    const h = Math.min(1600, Math.max(240, Math.round(height)));
    if (force || w !== this.state.width || h !== this.state.height) {
      this.state.width = w;
      this.state.height = h;
      if (force) this.state.event = getCurrentLocale() === 'zh-CN' ? '已适应窗口' : 'Fit to window';
      this.requestFrame();
    }
  }

  protected point(x: number, y: number, label: string) {
    if (!this.isConnected) return;
    const zh = getCurrentLocale() === 'zh-CN';
    const action = zh ? label.replace('move', '移动').replace('down', '按下').replace('up', '松开').replace('wheel', '滚轮') : label;
    this.state.pointer = 'X ' + Math.round(x) + '    Y ' + Math.round(y) + '    ' + action;
    this.paint();
  }

  protected type(text: string) {
    this.state.typed = (this.state.typed + text.replace(/[\r\n\t]/g, ' ')).slice(-34);
    this.paint();
  }

  protected key(code: number, down: boolean) {
    if (!this.isConnected) return;
    const name = keyName(code, this.protocol === 'rdp');
    const modifier = ['Ctrl', 'Alt', 'Shift', 'Win'].includes(name);
    if (!down) { this.modifiers.delete(name); return; }
    if (modifier) this.modifiers.add(name);
    this.state.event = [...this.modifiers, ...(modifier ? [] : [name])].join(' + ');
    if (!this.modifiers.size || (this.modifiers.size === 1 && this.modifiers.has('Shift'))) {
      if (name === 'Backspace') this.state.typed = Array.from(this.state.typed).slice(0, -1).join('');
      if (name === 'Enter') this.state.typed = '';
      if (name === 'Space') this.type(' ');
      if (name.length === 1) this.type(this.protocol === 'rdp' && !this.modifiers.size ? name.toLowerCase() : name);
    }
    this.paint();
  }

  releaseInputs() { this.modifiers.clear(); }

  protected dispose() {
    clearTimeout(this.timer);
    this.canvas.width = this.canvas.height = 0;
    this.receive = undefined;
    this.releaseInputs();
  }
}

export class RdpDesktop extends Desktop implements IRdpConnector {
  readonly protocol = 'rdp';
  readonly backend = 'freerdp';
  onEvent() { return () => {}; } // No remote cursor or clipboard.
  setViewportSize(width: number, height: number, force?: boolean) { this.resizeScreen(width, height, force); }
  sendPointer({ x, y, kind, button }: RdpPointerPayload) {
    this.point(x, y, kind + (button === undefined ? '' : ' · ' + button));
  }
  sendKey({ scancode, down }: RdpKeyboardPayload) { this.key(scancode, down); }
  async sendAction(action: RdpAction) {
    if (!this.isConnected) return;
    switch (action.kind) {
      case 'resize': this.resizeScreen(action.width, action.height, true); return;
      case 'text': case 'paste': this.type(action.text); return;
      case 'keys': this.state.event = action.scancodes.map(code => keyName(code, true)).join(' + '); break;
      case 'pause': this.state.event = 'Pause'; break;
    }
    this.paint();
  }
}

export class VncDesktop extends Desktop implements IVncConnector {
  readonly protocol = 'vnc';
  async onCursor() { /* Local pointer only. */ }
  async onClipboard() { /* The desktop never sends clipboard data. */ }
  resize(width: number, height: number) { this.resizeScreen(width, height); }
  private buttons = 0;
  sendPointer({ x, y, buttonMask }: VncPointerPayload) {
    this.point(x, y, buttonMask ? 'down · ' + buttonMask : this.buttons ? 'up' : 'move');
    this.buttons = buttonMask;
  }
  sendKey({ keySym, down }: VncKeyboardPayload) { this.key(keySym, down); }
  sendKeySequence({ keySyms }: VncKeySequencePayload) {
    this.state.event = keySyms.map(code => keyName(code, false)).join(' + ');
    this.paint();
  }
  async pasteClipboard(text: string) { if (this.isConnected) this.type(text); }
  async typeText(text: string) { if (this.isConnected) this.type(text); }
}
