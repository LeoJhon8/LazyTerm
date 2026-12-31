import { getCurrentLocale } from '@/i18n';
import type { RdpFramePayload } from '@/types/terminal';

export interface ScreenState {
  width: number;
  height: number;
  typed: string;
  event: string;
  pointer: string;
  refreshes: number;
}

// Each desktop is a local illustration. Only the input area needs to be sent
// again when the pointer moves or the user types.
export function drawScreen(canvas: HTMLCanvasElement, windows: boolean, host: string,
  state: ScreenState, full: boolean): RdpFramePayload {
  const { width, height } = state;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    full = true;
  }
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const zh = getCurrentLocale() === 'zh-CN';
  const scale = Math.min(1.6, width / 448, height / 334, Math.max(1, width / 1240));
  const w = width / scale;
  const h = height / scale;
  const panel = Math.min(490, w - 76);
  const x = (w - panel) / 2;
  const y = (h - 212) / 2 + (windows ? -18 : 14);
  const ink = windows ? '#172743' : '#f9f6ff';
  const muted = windows ? '#455c76' : '#c8bbd6';
  const accent = windows ? '#0564bb' : '#76e2be';
  const paper = windows ? '#f8fbff' : '#241f34';
  const rect = (left: number, top: number, a: number, b: number, color: string, radius = 0) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(left, top, a, b, radius);
    ctx.fill();
  };
  const text = (value: string, left: number, top: number, size: number, color: string, max = panel - 48, mono = false) => {
    ctx.fillStyle = color;
    ctx.font = (size >= 18 ? '600 ' : '500 ') + size + 'px ' + (mono ? 'Consolas, monospace' : '"Segoe UI", "Microsoft YaHei", sans-serif');
    ctx.fillText(value, left, top, max);
  };
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (full) {
    const sky = ctx.createLinearGradient(0, 0, w * .25, h);
    sky.addColorStop(0, windows ? '#a2e3ff' : '#493781');
    sky.addColorStop(.63, windows ? '#267bdf' : '#ef8785');
    sky.addColorStop(1, windows ? '#071d73' : '#ffce91');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    if (windows) {
      for (let i = 0; i < 6; i++) {
        const ribbon = ctx.createLinearGradient(w * .28, h, w * .7, 0);
        ribbon.addColorStop(0, '#042078');
        ribbon.addColorStop(.6, i % 2 ? '#1367dc' : '#1b93fa');
        ribbon.addColorStop(1, '#c3f5ff');
        ctx.fillStyle = ribbon;
        ctx.beginPath();
        ctx.moveTo(-2, h * (.26 + i * .13));
        ctx.bezierCurveTo(w * .54, h * (1.42 - i * .04), w * .53, h * (-.2 + i * .12), w + 1, h * (.15 + i * .095));
        ctx.lineTo(w + 1, h);
        ctx.lineTo(-2, h);
        ctx.fill();
      }
      rect(0, h - 44, w, 44, '#e9f5ffef');
      for (const dx of [0, 11]) for (const dy of [0, 11]) rect(w / 2 - 55 + dx, h - 32 + dy, 9, 9, '#0071d1');
      rect(w / 2 - 12, h - 32, 13, 6, '#eaa122', 2);
      rect(w / 2 - 12, h - 29, 24, 17, '#ffca45', 3);
      rect(w / 2 + 33, h - 34, 25, 23, '#213656', 4);
      text('>_', w / 2 + 37, h - 19, 13, '#fff', 18, true);
      rect(w / 2 + 38, h - 8, 14, 3, accent, 2);
      text('Windows', 18, h - 17, 13, ink);
    } else {
      ctx.fillStyle = '#ffe7ad';
      ctx.beginPath();
      ctx.arc(.81 * w, .36 * h, Math.min(w, h) * .1, 0, 2 * Math.PI);
      ctx.fill();
      for (const [i, color] of ['#975681', '#593770', '#30264e', '#161c39'].entries()) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let n = 0; n <= 20; n++) {
          ctx.lineTo(w * n / 20, h * (.52 + .112 * i + .085 * Math.sin(n * .7 + i) + .05 * Math.cos(n * 2.2 + i)));
        }
        ctx.lineTo(w, h);
        ctx.fill();
      }
      rect(0, 0, w, 30, '#171423');
      text(zh ? '活动' : 'Activities', 15, 20, 13, ink);
      text('Linux  /  ' + host, w / 2 - 64, 20, 13, ink, w / 2 - 24);
    }
    text('demo  ·  ' + (windows ? 'RDP' : 'VNC'), w - 99, windows ? h - 17 : 20, 13, ink, 92);
    ctx.shadowColor = '#08102655';
    ctx.shadowBlur = 30 * scale;
    ctx.shadowOffsetY = 10 * scale;
    rect(x, y, panel, 212, paper, 12);
    ctx.shadowColor = 'transparent';
    rect(x, y, panel, 39, windows ? '#e7f1fa' : '#393144', 12);
    rect(x, y + 26, panel, 13, windows ? '#e7f1fa' : '#393144');
    rect(x + 16, y + 15, 9, 9, windows ? '#118757' : '#76e2be', 5);
    text(host + (zh ? '   /   模拟桌面' : '   /   Simulated desktop'), x + 34, y + 24, 14, ink, panel - 105);
    text(windows ? 'RDP' : 'VNC', x + panel - 49, y + 24, 13, muted);
    text(zh ? '输入回显' : 'Input monitor', x + 22, y + 73, 21, ink);
    text(width + ' × ' + height + '   ·   #' + state.refreshes, x + panel - 162, y + 72, 13, muted, 145, true);
  }
  rect(x + 14, y + 81, panel - 28, 123, paper);
  rect(x + 21, y + 90, panel - 42, 46, windows ? '#dfecfa' : '#171423', 6);
  text(state.typed ? state.typed + '▏' : zh ? '点击桌面后输入文字' : 'Click the desktop and type',
    x + 33, y + 118, 16, state.typed ? ink : muted, panel - 66, true);
  text(state.event || (zh ? '就绪 · 可试用组合键' : 'Ready · Try a key sequence'), x + 23, y + 163, 15, accent);
  text(state.pointer || (zh ? '移动或点击鼠标以查看坐标' : 'Move or click to see coordinates'), x + 23, y + 190, 14, muted, panel - 48, true);
  const left = full ? 0 : Math.floor((x + 14) * scale);
  const top = full ? 0 : Math.floor((y + 81) * scale);
  const rw = full ? width : Math.ceil((panel - 28) * scale) + 1;
  const rh = full ? height : Math.ceil(123 * scale) + 1;
  return { desktopWidth: width, desktopHeight: height, fullFrame: full, encoding: 'rgba',
    regionLeft: left, regionTop: top, regionWidth: rw, regionHeight: rh,
    imageBytes: ctx.getImageData(left, top, rw, rh).data.buffer as ArrayBuffer };
}
