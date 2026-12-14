import type { Terminal } from "@xterm/xterm";
import { IS_ANDROID } from "@/lib/platform";

const DRAG_THRESHOLD = 8;
const LONG_PRESS_MS = 420;

/** Adapt Android touch gestures to xterm's local history or remote mouse mode. */
export function attachTerminalTouchScroll(terminal: Terminal, android?: {
  preview: (size: number | null) => void;
  commit: (size: number) => void;
  selection: {
    begin: (x: number, y: number) => boolean;
    move: (x: number, y: number) => void;
    end: () => void;
    dismiss: () => boolean;
  };
}) {
  const element = terminal.element!;
  const screen = element.querySelector<HTMLElement>(".xterm-screen")!;
  let touchId: number | null = null;
  let startX = 0;
  let startY = 0;
  let lastY = 0;
  let lastTime = 0;
  let dragging = false;
  let suppressTap = false;
  let longPress: number | undefined;
  let selecting = false;
  let selectionMoved = false;
  let remainder = 0;
  let velocity = 0;
  let frame: number | null = null;
  let pinch: { distance: number; initialSize: number; size: number } | null = null;
  const distanceBetween = (touches: TouchList) => Math.hypot(
    touches[0].clientX - touches[1].clientX,
    touches[0].clientY - touches[1].clientY,
  );

  const stopMomentum = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  const isLocalHistory = () => terminal.buffer.active.type === "normal"
    && terminal.modes.mouseTrackingMode === "none";
  const scroll = (pixels: number, clientX: number, clientY: number) => {
    const lineHeight = screen.getBoundingClientRect().height / terminal.rows;
    if (lineHeight <= 0) return;
    remainder += pixels / lineHeight;
    const lines = Math.trunc(remainder);
    remainder -= lines;
    if (lines === 0) return;
    if (isLocalHistory()) {
      terminal.scrollLines(lines);
    } else {
      // Use xterm's existing mouse protocol and alternate-screen handling.
      // Remote mouse reports represent one wheel step per event.
      for (let index = 0; index < Math.min(Math.abs(lines), terminal.rows); index++) {
        screen.dispatchEvent(new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          clientX,
          clientY,
          deltaMode: WheelEvent.DOM_DELTA_LINE,
          deltaY: Math.sign(lines),
        }));
      }
    }
  };
  const cancelGesture = () => {
    window.clearTimeout(longPress);
    if (selecting) android?.selection.dismiss();
    selecting = false;
    selectionMoved = false;
    if (pinch) android?.preview(null);
    pinch = null;
    touchId = null;
    dragging = false;
    stopMomentum();
  };
  const onStart = (event: TouchEvent) => {
    // A tap that stops a fling should not also focus xterm's textarea.
    suppressTap = IS_ANDROID && frame !== null;
    cancelGesture();
    if (android && event.touches.length === 2) {
      event.preventDefault();
      android.selection.dismiss();
      const size = terminal.options.fontSize ?? 14;
      pinch = { distance: Math.max(1, distanceBetween(event.touches)), initialSize: size, size };
      return;
    }
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    touchId = touch.identifier;
    startX = touch.clientX;
    startY = lastY = touch.clientY;
    lastTime = performance.now();
    velocity = remainder = 0;
    if (android && !suppressTap) {
      longPress = window.setTimeout(() => {
        selecting = android.selection.begin(startX, startY);
      }, LONG_PRESS_MS);
    }
  };
  const onMove = (event: TouchEvent) => {
    if (pinch && android && event.touches.length === 2) {
      event.preventDefault();
      event.stopPropagation();
      const size = Math.round(pinch.initialSize * distanceBetween(event.touches) / pinch.distance);
      if (size !== pinch.size) {
        pinch.size = size;
        android.preview(size);
      }
      return;
    }
    if (event.touches.length !== 1) {
      cancelGesture();
      return;
    }
    const touch = event.touches[0];
    if (touch.identifier !== touchId) return;
    if (selecting) {
      event.preventDefault();
      event.stopPropagation();
      // A slight wobble at a word boundary must not replace the clipboard.
      if (!selectionMoved && Math.hypot(touch.clientX - startX, touch.clientY - startY) < DRAG_THRESHOLD) return;
      selectionMoved = true;
      android?.selection.move(touch.clientX, touch.clientY);
      return;
    }
    if (!dragging) {
      const distance = Math.abs(touch.clientY - startY);
      const horizontal = Math.abs(touch.clientX - startX);
      if (Math.max(distance, horizontal) >= DRAG_THRESHOLD) window.clearTimeout(longPress);
      if (IS_ANDROID && horizontal >= DRAG_THRESHOLD) suppressTap = true;
      if (distance < DRAG_THRESHOLD || distance < horizontal) return;
      dragging = true;
      android?.selection.dismiss();
    }
    event.preventDefault();
    event.stopPropagation();
    const now = performance.now();
    const delta = lastY - touch.clientY;
    velocity = Math.max(-2.5, Math.min(2.5, delta / Math.max(1, now - lastTime)));
    scroll(delta, touch.clientX, touch.clientY);
    lastY = touch.clientY;
    lastTime = now;
  };
  const onEnd = (event: TouchEvent) => {
    window.clearTimeout(longPress);
    if (pinch && android) {
      event.preventDefault();
      event.stopPropagation();
      // A reflow resizes the remote PTY. Commit only once when the gesture ends.
      if (pinch.size !== pinch.initialSize) android.commit(pinch.size);
      cancelGesture();
      return;
    }
    if (touchId === null) return;
    touchId = null;
    if (selecting) {
      selecting = false;
      android?.selection.end();
      suppressTap = true;
    } else if (!dragging && android?.selection.dismiss()) {
      suppressTap = true;
    }
    if (!dragging && !suppressTap) return;
    // Suppress the compatibility click so a scroll does not open the keyboard.
    event.preventDefault();
    event.stopPropagation();
    if (!dragging) return;
    dragging = false;
    if (!isLocalHistory() || performance.now() - lastTime > 100) return;
    let previousTime = performance.now();
    const tick = (now: number) => {
      frame = null;
      if (!element.isConnected || element.getClientRects().length === 0
        || document.visibilityState !== "visible" || !isLocalHistory()) return;
      const elapsed = Math.min(now - previousTime, 32);
      previousTime = now;
      scroll(velocity * elapsed, startX, lastY);
      velocity *= Math.exp(-elapsed / 180);
      const buffer = terminal.buffer.active;
      if (Math.abs(velocity) < 0.02
        || velocity < 0 && buffer.viewportY === 0
        || velocity > 0 && buffer.viewportY === buffer.baseY) return;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
  };

  // Keep Radix's long-press timer and WebView's context menu out of touch selection.
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch") event.stopPropagation();
  };
  const onContextMenu = (event: MouseEvent) => {
    if (touchId === null && !pinch && (event as PointerEvent).pointerType !== "touch") return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  if (android) {
    screen.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("contextmenu", onContextMenu, true);
  }
  screen.addEventListener("touchstart", onStart, { passive: !android });
  screen.addEventListener("touchmove", onMove, { passive: false });
  screen.addEventListener("touchend", onEnd, { passive: false });
  screen.addEventListener("touchcancel", cancelGesture);
  window.addEventListener("blur", cancelGesture);
  const dispose = () => {
    cancelGesture();
    screen.removeEventListener("pointerdown", onPointerDown);
    element.removeEventListener("contextmenu", onContextMenu, true);
    screen.removeEventListener("touchstart", onStart);
    screen.removeEventListener("touchmove", onMove);
    screen.removeEventListener("touchend", onEnd);
    screen.removeEventListener("touchcancel", cancelGesture);
    window.removeEventListener("blur", cancelGesture);
  };
  return { dispose, stopMomentum };
}
