import { HoverTooltip } from "@/components/ui/tooltip";
import { useCallback, useEffect, useRef, useState } from "react";
import { X, Maximize2, PanelBottom, PanelLeft, PanelRight, PanelTop } from "lucide-react";
import { SessionIcon } from "./SessionIcon";

import { usePanesStore } from "@/store/panes";
import { useTabsStore } from "@/store/tabs";
import {
  TerminalViewClass,
  RemoteDesktopViewClass,
  VncViewClass,
} from "@/components/terminal";
import { cn } from "@/lib/utils";
import { IS_DESKTOP } from "@/lib/platform";
import { getDropZone, dropZoneToDirection, type DropZone } from "@/lib/pane-utils";
import { logger } from "@/lib/logger";
import {
  TAB_DRAG_CANCEL_EVENT,
  TAB_DRAG_START_EVENT,
  TAB_DRAG_MOVE_EVENT,
  TAB_DRAG_END_EVENT,
  tabDragState,
} from "@/lib/tab-drag-state";
import { useI18n } from "@/i18n";
import { connectionQualityScheduler } from "@/services/connection/ConnectionQualityScheduler";

interface PaneViewProps {
  paneId: string;
  isVisible: boolean;
  isSplit: boolean;
}

export function PaneView({ paneId, isVisible, isSplit }: PaneViewProps) {
  const activeTabId = useTabsStore((state) => state.activeTabId);
  const focusedPaneId = usePanesStore((state) =>
    activeTabId ? state.workspaces[activeTabId]?.focusedPaneId : null
  );
  const focusPane = usePanesStore((state) => state.focusPane);
  const removePane = usePanesStore((state) => state.removePane);
  const maximizePane = usePanesStore((state) => state.maximizePane);
  const mergeWorkspace = usePanesStore((state) => state.mergeWorkspace);

  const [dropZone, setDropZone] = useState<DropZone | null>(null);
  const [isTabDragging, setIsTabDragging] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const leaf = usePanesStore((state) => state.getLeafById(paneId));
  const isFocused = focusedPaneId === paneId;
  const session = useTabsStore((state) => state.sessions.find((item) => item.id === leaf?.sessionId));
  const nativeRdp = session?.connector?.protocol === "rdp" && session.connector.backend === "msrdpax"
    ? session.connector
    : null;
  const isNativeRdpPane = nativeRdp !== null;
  const showDockedPaneControls = isSplit && (IS_DESKTOP || isNativeRdpPane);

  useEffect(() => {
    if (!nativeRdp || !isVisible || !isSplit) return;
    return nativeRdp.onFocus(() => {
      if (useTabsStore.getState().activeTabId !== activeTabId) return;
      if (usePanesStore.getState().getActiveWorkspace().focusedPaneId !== paneId) {
        focusPane(paneId);
      }
    });
  }, [nativeRdp, isVisible, isSplit, activeTabId, paneId, focusPane]);

  useEffect(() => {
    const sessionId = session?.id;
    if (!sessionId) {
      return;
    }
    connectionQualityScheduler.setSessionVisible(sessionId, isVisible);
    return () => connectionQualityScheduler.setSessionVisible(sessionId, false);
  }, [isVisible, session?.id]);

  const syncSinglePaneTabTitle = useCallback((tabId: string) => {
    const remainingLeaves = usePanesStore.getState().getAllLeaves(tabId);
    if (remainingLeaves.length !== 1) {
      return;
    }

    const remainingSessionId = remainingLeaves[0]?.sessionId;
    if (!remainingSessionId) {
      return;
    }

    const remainingSession = useTabsStore.getState().sessions.find(
      (item) => item.id === remainingSessionId
    );
    if (!remainingSession) {
      return;
    }

    useTabsStore.getState().updateTab(tabId, { title: remainingSession.title });
  }, []);

  useEffect(() => {
    if (!isVisible) {
      setIsTabDragging(false);
      setDropZone(null);
      return;
    }

    const getDropZoneAt = (x: number, y: number): DropZone | null => {
      const container = containerRef.current;
      if (!container) {
        return null;
      }

      const rect = container.getBoundingClientRect();
      const isInside = rect.width > 0
        && rect.height > 0
        && x >= rect.left
        && x <= rect.right
        && y >= rect.top
        && y <= rect.bottom;
      if (!isInside) {
        return null;
      }

      const relativeX = (x - rect.left) / rect.width;
      const relativeY = (y - rect.top) / rect.height;
      return getDropZone(relativeX, relativeY);
    };

    const handleDragStart = () => {
      setIsTabDragging(true);
    };

    const handleDragMove = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail) {
        return;
      }

      const { x, y } = detail;
      setIsTabDragging(true);
      setDropZone(detail.sessionId === useTabsStore.getState().activeTabId ? null : getDropZoneAt(x, y));
    };

    const handleDragEnd = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      setIsTabDragging(false);

      if (!detail) {
        setDropZone(null);
        return;
      }

      const { x, y, sessionId: draggedTabId } = detail;
      const zone = getDropZoneAt(x, y);

      if (draggedTabId && zone) {
        const direction = dropZoneToDirection(zone);

        logger.info("FE/PaneView", "Tab dropped on pane", { paneId, draggedTabId, zone, direction });

        const currentActiveTabId = useTabsStore.getState().activeTabId;
        if (draggedTabId === currentActiveTabId) {
          setDropZone(null);
          return;
        }

        if (!mergeWorkspace(draggedTabId, paneId, direction, zone)) {
          logger.warn("FE/PaneView", "Tab drop did not create a pane", { paneId, draggedTabId, zone });
        }
      }

      setDropZone(null);
    };

    const handleDragCancel = () => {
      setIsTabDragging(false);
      setDropZone(null);
    };

    window.addEventListener(TAB_DRAG_START_EVENT, handleDragStart);
    window.addEventListener(TAB_DRAG_MOVE_EVENT, handleDragMove);
    window.addEventListener(TAB_DRAG_END_EVENT, handleDragEnd);
    window.addEventListener(TAB_DRAG_CANCEL_EVENT, handleDragCancel);

    if (tabDragState.input === "pointer" && tabDragState.sessionId !== useTabsStore.getState().activeTabId) {
      setIsTabDragging(true);
      setDropZone(getDropZoneAt(tabDragState.pointerX, tabDragState.pointerY));
    }

    return () => {
      window.removeEventListener(TAB_DRAG_START_EVENT, handleDragStart);
      window.removeEventListener(TAB_DRAG_MOVE_EVENT, handleDragMove);
      window.removeEventListener(TAB_DRAG_END_EVENT, handleDragEnd);
      window.removeEventListener(TAB_DRAG_CANCEL_EVENT, handleDragCancel);
    };
  }, [isVisible, paneId, mergeWorkspace]);

  const handlePaneClick = useCallback(() => {
    if (isVisible && !isFocused) focusPane(paneId);
  }, [focusPane, paneId, isVisible, isFocused]);

  const handleClose = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();

    const currentTabId = useTabsStore.getState().activeTabId;
    const sessionId = leaf?.sessionId;

    if (sessionId) {
      useTabsStore.getState().removeSession(sessionId);
    }

    removePane(paneId);

    if (currentTabId) {
      syncSinglePaneTabTitle(currentTabId);
    }
  }, [leaf?.sessionId, paneId, removePane, syncSinglePaneTabTitle]);

  const handleMaximize = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();

    if (!maximizePane(paneId)) return;
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("lazy-term-focus"));
    });
  }, [maximizePane, paneId]);

  if (!leaf || !session) {
    return null;
  }

  // 只在指针进入原生 RDP 面板时让出拖放区域，标签栏内排序保持远程画面可见。
  const previewNativeDrop = isNativeRdpPane && isTabDragging && dropZone !== null;

  return (
    <div
      ref={containerRef}
      data-focused={isFocused ? "true" : "false"}
      className={cn(
        "workspace-pane group relative flex h-full w-full min-h-0 flex-col overflow-hidden transition-colors",
        isSplit && "border",
        isSplit && !IS_DESKTOP && (isFocused ? "border-primary/70" : "border-border/40"),
      )}
      onClick={handlePaneClick}
      onFocusCapture={handlePaneClick}
    >
      {showDockedPaneControls && (
        <div
          className={cn(
            "relative z-20 flex shrink-0 items-center border-b",
            IS_DESKTOP
              ? "pane-header"
              : "h-8 justify-end border-border/50 bg-background/95 pl-2 backdrop-blur-sm",
          )}
          onMouseDown={(event) => {
            // 点击当前标题的空白处时保留终端输入焦点。
            if (IS_DESKTOP && isFocused && !(event.target as Element).closest("button")) {
              event.preventDefault();
            }
          }}
        >
          {IS_DESKTOP ? (
            <div className="pane-title flex min-w-0 flex-1 items-center gap-1.5">
              <SessionIcon type={session.type} className="size-3.5 shrink-0" />
              <HoverTooltip content={session.title}>
                <span className="truncate">{session.title}</span>
              </HoverTooltip>
            </div>
          ) : (
            <div className="mr-auto truncate text-[11px] text-muted-foreground/70">
              {session.title}
            </div>
          )}
          <PaneControlButtons
            onClose={handleClose}
            onMaximize={handleMaximize}
            showMaximize
            compact
          />
        </div>
      )}

      <div className="relative min-h-0 flex-1">
        {session.type === "rdp" ? (
          <RemoteDesktopViewClass
            key={session.id}
            paneId={paneId}
            sessionId={session.id}
            isVisible={isVisible && !previewNativeDrop}
          />
        ) : session.type === "vnc" ? (
          <VncViewClass
            key={session.id}
            paneId={paneId}
            sessionId={session.id}
            isVisible={isVisible}
          />
        ) : (
          <TerminalViewClass
            key={session.id}
            paneId={paneId}
            sessionId={session.id}
            isVisible={isVisible}
          />
        )}
      </div>

      {previewNativeDrop && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center gap-2 bg-background px-4 text-sm text-muted-foreground">
          <SessionIcon type={session.type} className="size-5 shrink-0" />
          <span className="truncate">{session.title}</span>
        </div>
      )}
      {isTabDragging && dropZone && <DropZoneOverlay zone={dropZone} />}

      {!showDockedPaneControls && isSplit && (
        <PaneControls
          onClose={handleClose}
          onMaximize={handleMaximize}
          showMaximize
        />
      )}
    </div>
  );
}

const dropZoneIcons = { left: PanelLeft, right: PanelRight, top: PanelTop, bottom: PanelBottom };

function DropZoneOverlay({ zone }: { zone: DropZone }) {
  const { t } = useI18n();
  const ZoneIcon = dropZoneIcons[zone];
  const overlayStyle: Record<DropZone, string> = {
    left: "left-0 top-0 h-full w-1/2",
    right: "left-1/2 top-0 h-full w-1/2",
    top: "left-0 top-0 h-1/2 w-full",
    bottom: "left-0 top-1/2 h-1/2 w-full",
  };
  const overlayLabel: Record<DropZone, string> = {
    left: t("← 左侧分屏"),
    right: t("右侧分屏 →"),
    top: t("↑ 上方分屏"),
    bottom: t("下方分屏 ↓"),
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-50">
      <div
        className={cn(
          "absolute transition-all duration-150 motion-reduce:transition-none",
          IS_DESKTOP ? "pane-drop-zone" : "rounded-sm border-2 border-primary/60 bg-primary/15",
          overlayStyle[zone],
        )}
      >
        <div className="absolute inset-0 flex items-center justify-center">
          <div className={cn(
            "rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground shadow-lg",
            IS_DESKTOP && "pane-drop-label",
          )}>
            {IS_DESKTOP && <ZoneIcon className="size-4 shrink-0" aria-hidden="true" />}
            <span>{overlayLabel[zone]}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function PaneControls({
  onClose,
  onMaximize,
  showMaximize,
}: {
  onClose: (e: React.MouseEvent) => void;
  onMaximize: (e: React.MouseEvent) => void;
  showMaximize: boolean;
}) {
  return (
    <div
      className={cn(
        "absolute left-0 right-0 top-0 z-20",
        "flex h-8 items-center justify-end",
        "bg-gradient-to-b from-background/90 to-transparent",
        "opacity-0 -translate-y-full transition-all duration-200",
        "group-hover:translate-y-0 group-hover:opacity-100",
      )}
    >
      <PaneControlButtons
        onClose={onClose}
        onMaximize={onMaximize}
        showMaximize={showMaximize}
      />
    </div>
  );
}

function PaneControlButtons({
  onClose,
  onMaximize,
  showMaximize,
  compact = false,
}: {
  onClose: (e: React.MouseEvent) => void;
  onMaximize: (e: React.MouseEvent) => void;
  showMaximize: boolean;
  compact?: boolean;
}) {
  const { t } = useI18n();

  return (
    <div className={cn("pane-actions flex items-center gap-1 pr-2", compact ? "" : "pt-1")}>
      {showMaximize && (
        <HoverTooltip content={t("最大化面板")}>
          <button
            className="rounded-sm p-0.5 text-muted-foreground/70 transition-colors hover:bg-accent/80 hover:text-foreground"
            onClick={onMaximize}
            aria-label={t("最大化面板")}
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        </HoverTooltip>
      )}
      <HoverTooltip content={t("关闭面板")}>
        <button
          className="rounded-sm p-0.5 text-muted-foreground/70 transition-colors hover:bg-destructive/20 hover:text-destructive"
          onClick={onClose}
          aria-label={t("关闭面板")}
        >
          <X className="h-3 w-3" />
        </button>
      </HoverTooltip>
    </div>
  );
}
