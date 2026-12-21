import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Terminal } from "@xterm/xterm";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { ArrowDownToLine, ClipboardPaste, Copy, Monitor, Search, TextSelect, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useAndroidBackHandler } from "@/hooks/useAndroidBackHandler";
import { useI18n } from "@/i18n";
import { ANDROID_BACK_PRIORITY } from "@/lib/android-back";
import { usePanesStore } from "@/store/panes";
import { createTouchSelection, type TouchSelectionLayout } from "./android-terminal-selection";
import type { TerminalInstance } from "./terminal-runtime";
import { attachTerminalTouchScroll } from "./terminal-touch-scroll";

function positionToolbar(bar: HTMLElement, handles: (HTMLElement | null)[], preferBottom: boolean) {
  const pane = bar.parentElement!.getBoundingClientRect();
  const rect = bar.getBoundingClientRect();
  const gap = 8;
  const limit = Math.max(0, pane.height - rect.height);
  const top = Math.min(gap, limit / 2);
  const bottom = limit - top;
  const obstacles = handles
    .filter((handle): handle is HTMLElement => !!handle)
    .map((handle) => handle.getBoundingClientRect())
    .filter((handle) => handle.right > rect.left && handle.left < rect.right);

  // Try both edges first. A selection spanning the pane can leave room only
  // between its handles. In a very short pane minimize the overlap.
  const candidates = preferBottom ? [bottom, top] : [top, bottom];
  for (const handle of obstacles) {
    candidates.push(handle.bottom - pane.top + gap, handle.top - pane.top - rect.height - gap);
  }
  let best = candidates[0];
  let leastOverlap = Infinity;
  for (const candidate of candidates) {
    const y = Math.max(0, Math.min(limit, candidate));
    const start = pane.top + y;
    const overlap = obstacles.reduce((sum, handle) => sum + Math.max(0,
      Math.min(start + rect.height, handle.bottom + gap) - Math.max(start, handle.top - gap),
    ), 0);
    if (overlap < leastOverlap) {
      leastOverlap = overlap;
      best = y;
    }
    if (!overlap) break;
  }
  bar.style.top = `${best}px`;
}

function SelectionAction({ label, hint, icon: Icon, action, disabled }: {
  label: string;
  hint: string;
  icon: LucideIcon;
  action: () => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const suppressClick = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const finishPress = () => {
    if (!start.current) return;
    window.clearTimeout(timer.current);
    start.current = null;
    setOpen(false);
  };

  return (
    <Tooltip open={open} onOpenChange={setOpen} disableHoverableContent>
      <TooltipTrigger asChild>
        <Button
          type="button" variant="ghost"
          className="h-12 min-w-11 shrink-0 select-none flex-col gap-1 px-1.5 py-1 text-2xs leading-tight active:bg-(--mobile-pressed) aria-disabled:opacity-disabled aria-disabled:hover:bg-transparent aria-disabled:hover:text-inherit aria-disabled:active:bg-transparent"
          aria-disabled={disabled}
          onPointerDown={(event) => {
            if (!event.isPrimary) return;
            suppressClick.current = false;
            if (event.pointerType !== "touch") return;
            start.current = { x: event.clientX, y: event.clientY };
            timer.current = window.setTimeout(() => {
              // WebView may dispatch a click after the finger is lifted.
              suppressClick.current = true;
              setOpen(true);
            }, 450);
          }}
          onPointerMove={(event) => {
            const point = start.current;
            if (point && Math.hypot(event.clientX - point.x, event.clientY - point.y) > 8) {
              suppressClick.current = true;
              finishPress();
            }
          }}
          onPointerUp={finishPress}
          onPointerCancel={finishPress}
          onPointerLeave={finishPress}
          onKeyDown={() => { suppressClick.current = false; }}
          onClick={() => {
            if (!disabled && !suppressClick.current) action();
          }}
        >
          <Icon aria-hidden="true" />
          {label}
        </Button>
      </TooltipTrigger>
      <TooltipContent collisionPadding={8}>{hint}</TooltipContent>
    </Tooltip>
  );
}

export function AndroidTerminalControls({ instance, paneId, clampFontSize, onCopy, onPaste, onSearch }: {
  instance: TerminalInstance;
  paneId: string;
  clampFontSize: (size: number) => number;
  onCopy: () => void;
  onPaste: () => void;
  onSearch: () => void;
}) {
  const { terminal } = instance;
  const { t } = useI18n();
  const [preview, setPreview] = useState<number | null>(null);
  const [showJump, setShowJump] = useState(false);
  const stopMomentum = useRef<(() => void) | null>(null);
  const selection = useRef<ReturnType<typeof createTouchSelection> | null>(null);
  const [layout, setLayout] = useState<TouchSelectionLayout | null>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const startHandle = useRef<HTMLButtonElement>(null);
  const endHandle = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const bar = toolbar.current;
    if (!bar || !layout) return;
    positionToolbar(bar, [startHandle.current, endHandle.current], layout.toolbarBelow);
  }, [layout, t]);

  useAndroidBackHandler(!!layout, () => selection.current?.dismiss() ?? false, ANDROID_BACK_PRIORITY.panel - 1);

  useEffect(() => {
    const controller = createTouchSelection(instance, setLayout);
    selection.current = controller;
    const gesture = attachTerminalTouchScroll(terminal, {
      selection: controller,
      preview: (size) => setPreview(size === null ? null : clampFontSize(size)),
      commit: (size) => usePanesStore.getState().setPaneFontSizeOverride(paneId, clampFontSize(size)),
    });
    stopMomentum.current = gesture.stopMomentum;
    const update = () => {
      const buffer = terminal.buffer.active;
      setShowJump(buffer.type === "normal" && buffer.viewportY < buffer.baseY);
      controller.refresh();
    };
    const reset = () => {
      controller.dismiss();
      update();
    };
    const subscriptions = [
      terminal.onScroll(update),
      terminal.onResize(reset),
      terminal.buffer.onBufferChange(reset),
      terminal.onSelectionChange(controller.refresh),
    ];
    update();
    return () => {
      subscriptions.forEach((item) => item.dispose());
      stopMomentum.current = null;
      gesture.dispose();
      controller.dismiss();
      selection.current = null;
    };
  }, [instance, terminal, paneId, clampFontSize]);

  const dismiss = () => selection.current?.dismiss();
  const copyScreen = async () => {
    const text = readVisibleTerminalText(terminal);
    if (!text) return;
    try {
      await writeText(text);
      toast.success(t("已复制到剪贴板"));
      dismiss();
    } catch {
      toast.error(t("复制失败"));
    }
  };

  const handle = (side: "start" | "end") => {
    const point = layout?.[side];
    // Keep pointer capture when incoming output scrolls a handle off screen.
    if (!point && !layout?.adjusting) return null;
    const start = side === "start";
    return (
      <button
        ref={start ? startHandle : endHandle}
        type="button"
        aria-label={start ? t("选区起点") : t("选区终点")}
        className="absolute z-40 grid size-10 touch-none select-none place-items-center"
        style={point ? {
          left: `clamp(-10px, ${point.x - 20}px, 100% - 30px)`,
          top: `clamp(-10px, ${point.y - (start ? 32 : 8)}px, 100% - 30px)`,
        } : { visibility: "hidden" }}
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (event.isPrimary && selection.current?.beginHandle(side, event.clientX, event.clientY)) {
            event.currentTarget.setPointerCapture(event.pointerId);
          }
        }}
        onPointerMove={(event) => {
          if (event.isPrimary && event.currentTarget.hasPointerCapture(event.pointerId)) {
            selection.current?.move(event.clientX, event.clientY);
          }
        }}
        onPointerUp={(event) => { if (event.isPrimary) selection.current?.end(); }}
        onPointerCancel={(event) => { if (event.isPrimary) dismiss(); }}
        onLostPointerCapture={(event) => { if (event.isPrimary) selection.current?.end(); }}
        onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
      >
        <span className="size-4 rounded-full bg-primary shadow-md ring-1 ring-background" />
      </button>
    );
  };

  return (
    <>
      {handle("start")}
      {handle("end")}
      {layout && !layout.adjusting && (
        <div
          ref={toolbar}
          className="absolute left-1/2 top-0 z-30 flex w-max max-w-full -translate-x-1/2 overflow-x-auto rounded-lg border border-(--mobile-divider) bg-popover p-1 text-popover-foreground shadow-(--dialog-shadow) [&_svg]:stroke-[1.7]"
          onPointerDown={(event) => { event.preventDefault(); event.stopPropagation(); }}
          onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); }}
        >
          <SelectionAction
            label={t("复制选区")} hint={t("将选中文字复制到剪贴板")}
            icon={Copy} action={onCopy} disabled={!layout.canCopy}
          />
          <SelectionAction
            label={t("粘贴")} hint={t("粘贴剪贴板")}
            icon={ClipboardPaste} action={() => { dismiss(); onPaste(); }}
          />
          <SelectionAction
            label={t("复制整屏")} hint={t("复制当前屏幕可见的终端文字")}
            icon={Monitor} action={copyScreen}
          />
          <SelectionAction
            label={t("全选")} hint={t("选中全部终端内容，包括历史输出")}
            icon={TextSelect} action={() => terminal.selectAll()}
          />
          <SelectionAction
            label={t("查找")} hint={t("查找终端内容")}
            icon={Search} action={() => { dismiss(); onSearch(); }}
          />
        </div>
      )}
      {preview !== null && (
        <div className="pointer-events-none absolute left-1/2 top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-(--mobile-divider) bg-popover px-4 py-2 text-sm text-popover-foreground shadow-(--dialog-shadow)">
          {t("字号 {size} px", { size: preview })}
        </div>
      )}
      {showJump && !layout && (
        <Button
          type="button" variant="outline" size="icon"
          className="absolute bottom-3 right-3 z-20 size-11 rounded-full border-(--mobile-divider) bg-(--mobile-surface) text-(--mobile-emphasis) shadow-md active:bg-(--mobile-pressed)"
          aria-label={t("回到底部")}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            stopMomentum.current?.();
            terminal.scrollToBottom();
          }}
        >
          <ArrowDownToLine />
        </Button>
      )}
    </>
  );
}

function readVisibleTerminalText(terminal: Terminal) {
  const buffer = terminal.buffer.active;
  let text = "";
  for (let row = 0; row < terminal.rows; row++) {
    const line = buffer.getLine(buffer.viewportY + row);
    if (!line) break;
    if (row > 0 && !line.isWrapped) text += "\n";
    const wraps = buffer.getLine(buffer.viewportY + row + 1)?.isWrapped;
    text += line.translateToString(!wraps);
  }
  return text.replace(/\n+$/, "");
}
