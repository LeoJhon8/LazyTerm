import { useEffect, useRef, useState } from "react";

import { logger } from "@/lib/logger";
import { getRdpFitWindowEventName } from "@/lib/rdp-resolution";
import { toast } from "@/components/ui/toast";
import { useSettingsStore } from "@/store/settings";
import { useTabsStore } from "@/store/tabs";
import { currentMonitor, getCurrentWindow, primaryMonitor } from "@tauri-apps/api/window";

import type {
  INativeRdpConnector,
  NativeHostRect,
  NativeRdpStatePayload,
} from "@/types/terminal";
import { ConnectionStatusOverlay } from "./ConnectionStatusOverlay";
import { RdpCredentialsDialog, type RdpCredentials } from "@/components/dialogs/RdpCredentialsDialog";
import { resolveRdpCredential } from "@/store/credentials";
import { tCurrent, useI18n } from "@/i18n";
import { windowResizeCoordinator } from "@/services/windowResizeCoordinator";

const NATIVE_RDP_OVERLAY_EVENT = "lazy-native-rdp-overlay";
const READY_STATES: NativeRdpStatePayload["state"][] = ["connected"];
const FAILED_STATES: NativeRdpStatePayload["state"][] = ["error"];
const DISCONNECTED_STATES: NativeRdpStatePayload["state"][] = ["disconnected", "closed"];
const HISTORY_READY_STATES: NativeRdpStatePayload["state"][] = ["hidden", "visible", "focused", "connected"];
const REACTIVATION_GRACE_MS = 700;
const NATIVE_RDP_LIVE_LAYOUT_INTERVAL_MS = 60;
const DPI_SCALE_CACHE_MS = 2_000;

let cachedDpiScale = 1;
let cachedDpiScaleAt = 0;
let dpiScaleRequest: Promise<number> | null = null;

async function resolveDpiVirtualizationScale(forceRefresh = false): Promise<number> {
  const now = performance.now();
  if (!forceRefresh && now - cachedDpiScaleAt < DPI_SCALE_CACHE_MS) {
    return cachedDpiScale;
  }
  if (dpiScaleRequest) {
    return dpiScaleRequest;
  }

  dpiScaleRequest = Promise.all([currentMonitor(), primaryMonitor()])
    .then(([current, primary]) => {
      if (!current || !primary) {
        return 1;
      }

      const onPrimary = current.position.x === primary.position.x
        && current.position.y === primary.position.y
        && current.size.width === primary.size.width
        && current.size.height === primary.size.height;

      return onPrimary ? 1 : Math.max(1, primary.scaleFactor || 1);
    })
    .then((scale) => {
      cachedDpiScale = scale;
      cachedDpiScaleAt = performance.now();
      return scale;
    })
    .finally(() => {
      dpiScaleRequest = null;
    });

  return dpiScaleRequest;
}

function resolveOverlayMode(
  payload: NativeRdpStatePayload,
  hasConnectionHistory: boolean,
): "connecting" | "failed" | "disconnected" | "none" {
  if (FAILED_STATES.includes(payload.state)) {
    return hasConnectionHistory ? "disconnected" : "failed";
  }

  if (DISCONNECTED_STATES.includes(payload.state)) {
    return hasConnectionHistory ? "disconnected" : "failed";
  }

  // 分屏或最大化会重新挂载视图。已连接的宿主可能只回放最近的窗口事件，
  // 不会为了新视图再次发送 connected。实际显示仍由连接状态和认证弹窗共同控制。
  if (READY_STATES.includes(payload.state)
    || (hasConnectionHistory && ["hidden", "visible", "focused", "mounted", "state"].includes(payload.state))) {
    return "none";
  }

  return "connecting";
}

// Returns physical screen coordinates so the Win32 sidecar can use them with
// SetWindowPos without any child-window DPI or parent-origin adjustments.
async function readHostRect(
  element: HTMLDivElement,
  refreshDpiScale = false,
): Promise<NativeHostRect> {
  // innerPosition() gives the content-area origin in physical screen pixels.
  const [winPos, virtualizationScale] = await Promise.all([
    getCurrentWindow().innerPosition(),
    resolveDpiVirtualizationScale(refreshDpiScale),
  ]);
  // The sidebar can move the viewport while these native queries are in flight.
  const viewportRect = element.getBoundingClientRect();
  const scaleFactor = window.devicePixelRatio || 1;

  return {
    x: Math.round((winPos.x + viewportRect.left * scaleFactor) * virtualizationScale),
    y: Math.round((winPos.y + viewportRect.top * scaleFactor) * virtualizationScale),
    width: Math.max(0, Math.round(viewportRect.width * scaleFactor * virtualizationScale)),
    height: Math.max(0, Math.round(viewportRect.height * scaleFactor * virtualizationScale)),
    scaleFactor: scaleFactor * virtualizationScale,
  };
}

function readMenuOverlayBounds(): DOMRect | null {
  const menuElements = Array.from(document.body.querySelectorAll<HTMLElement>([
    "[role='menu'][data-state='open']",
    "[role='listbox'][data-state='open']",
  ].join(", ")));
  const rects = menuElements
    .map((element) => (
      element.closest<HTMLElement>("[data-radix-popper-content-wrapper]") ?? element
    ).getBoundingClientRect())
    .filter((rect) => rect.width > 0 && rect.height > 0);
  if (rects.length === 0) {
    return null;
  }

  const padding = 8;
  const left = Math.min(...rects.map((rect) => rect.left)) - padding;
  const top = Math.min(...rects.map((rect) => rect.top)) - padding;
  const right = Math.max(...rects.map((rect) => rect.right)) + padding;
  const bottom = Math.max(...rects.map((rect) => rect.bottom)) + padding;
  return new DOMRect(left, top, right - left, bottom - top);
}

function resolveOverlayScreenRect(
  overlayBounds: DOMRect,
  container: HTMLDivElement,
  hostRect: NativeHostRect,
): NativeHostRect {
  const containerBounds = container.getBoundingClientRect();
  const scaleFactor = hostRect.scaleFactor || 1;
  return {
    x: Math.round(hostRect.x + (overlayBounds.left - containerBounds.left) * scaleFactor),
    y: Math.round(hostRect.y + (overlayBounds.top - containerBounds.top) * scaleFactor),
    width: Math.max(0, Math.round(overlayBounds.width * scaleFactor)),
    height: Math.max(0, Math.round(overlayBounds.height * scaleFactor)),
    scaleFactor,
  };
}

function sameHostRect(a: NativeHostRect | null, b: NativeHostRect): boolean {
  return !!a
    && a.x === b.x
    && a.y === b.y
    && a.width === b.width
    && a.height === b.height
    && a.scaleFactor === b.scaleFactor;
}

export function NativeRdpHostView({
  sessionId,
  hostLabel,
  connector,
  isVisible,
  onVisualReady,
}: {
  sessionId: string;
  hostLabel: string;
  connector: INativeRdpConnector;
  isVisible: boolean;
  onVisualReady?: () => void;
}) {
  const { t } = useI18n();
  const initialState = connector.getLatestState();
  const initialHasConnectionHistory = connector.hasEverConnected() || HISTORY_READY_STATES.includes(initialState.state);
  const initialOverlayMode = resolveOverlayMode(initialState, initialHasConnectionHistory);
  const reconnectSession = useTabsStore((state) => state.reconnectSession);
  const session = useTabsStore((store) => store.sessions.find((item) => item.id === sessionId));
  const connectionStatus = session?.connectionStatus;
  const hasBackgroundImage = useSettingsStore((state) => state.backgroundImageEnabled && !!state.backgroundImage);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isVisibleRef = useRef(isVisible);
  const hasReachedReadyStateRef = useRef(initialHasConnectionHistory || initialOverlayMode === "none");
  const activationGraceUntilRef = useRef(
    initialHasConnectionHistory ? performance.now() + REACTIVATION_GRACE_MS : 0
  );
  const [blockingOverlayVisible, setBlockingOverlayVisible] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [editingCredentials, setEditingCredentials] = useState(false);
  const [overlayMode, setOverlayMode] = useState<"connecting" | "failed" | "disconnected" | "none">(initialOverlayMode);
  const [state, setState] = useState<NativeRdpStatePayload>(initialState);
  const stateRef = useRef(state);
  const [hostRectMounted, setHostRectMounted] = useState(false);
  const visualReadyNotifiedRef = useRef(false);
  const lastMountedRectRef = useRef<NativeHostRect | null>(null);

  isVisibleRef.current = isVisible;

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    let disposed = false;

    connector.onState((payload) => {
      if (!disposed) {
        if (payload.state === "resize-failed") {
          toast.error(tCurrent("无法调整远程桌面分辨率。"), payload.detail);
          return;
        }
        setRetrying(false);
        setState(payload);
        const hasConnectionHistory = hasReachedReadyStateRef.current || connector.hasEverConnected();
        const withinActivationGrace = hasConnectionHistory && performance.now() < activationGraceUntilRef.current;

        if (FAILED_STATES.includes(payload.state)) {
          setOverlayMode(withinActivationGrace ? "connecting" : (hasConnectionHistory ? "disconnected" : "failed"));
          return;
        }

        if (DISCONNECTED_STATES.includes(payload.state)) {
          setOverlayMode(withinActivationGrace ? "connecting" : (hasConnectionHistory ? "disconnected" : "failed"));
          if (!hasConnectionHistory && payload.state !== "error") {
            setState({
              ...payload,
              state: "error",
              detail: payload.detail ?? t("Windows 远程桌面连接未能建立。"),
            });
          }
          return;
        }

        if (READY_STATES.includes(payload.state)) {
          hasReachedReadyStateRef.current = true;
          activationGraceUntilRef.current = 0;
          setOverlayMode("none");
          return;
        }

        if (!hasReachedReadyStateRef.current) {
          setOverlayMode("connecting");
        } else if (payload.state === "connecting" || payload.state === "launching") {
          setOverlayMode("connecting");
        }
      }
    }).catch((error) => {
      if (!disposed) {
        const hasConnectionHistory = hasReachedReadyStateRef.current || connector.hasEverConnected();
        setRetrying(false);
        hasReachedReadyStateRef.current = hasConnectionHistory;
        setOverlayMode(hasConnectionHistory ? "disconnected" : "failed");
        setState({
          state: "error",
          detail: error instanceof Error ? error.message : String(error),
        });
      }
    });

    const disposeClose = connector.onClose(() => {
      if (!disposed) {
        const latestState = connector.getLatestState();
        if (latestState.state === "error") {
          setState(latestState);
          return;
        }

        const hasConnectionHistory = hasReachedReadyStateRef.current || connector.hasEverConnected();
        setRetrying(false);
        hasReachedReadyStateRef.current = hasConnectionHistory;
        setOverlayMode(hasConnectionHistory ? "disconnected" : "failed");
        setState({
          state: hasConnectionHistory ? "closed" : "error",
          detail: latestState.detail ?? (hasConnectionHistory
            ? t("Native RDP 原生宿主会话已断开。")
            : t("Windows 远程桌面连接未能建立。")),
        });
      }
    });

    return () => {
      disposed = true;
      disposeClose();
    };
  }, [connector]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) {
      return;
    }

    let disposed = false;
    let initialMountDone = false;
    let pushInFlight = false;
    let pendingPush: {
      initial: boolean;
      generation: number;
      refreshDpiScale: boolean;
      fitToWindow: boolean;
    } | null = null;
    let lastLivePushAt = 0;
    setHostRectMounted(false);
    void connector.setVisible(false);

    const drainPushes = async () => {
      if (pushInFlight || disposed) {
        return;
      }

      pushInFlight = true;
      let fitting = false;
      try {
        while (pendingPush && !disposed) {
          const request = pendingPush;
          pendingPush = null;
          fitting = request.fitToWindow;
          const rect = await readHostRect(element, fitting || request.refreshDpiScale);
          if (disposed) {
            return;
          }

          if (!request.initial && !fitting && sameHostRect(lastMountedRectRef.current, rect)) {
            continue;
          }

          const mountedRect = {
            ...rect,
            generation: request.generation,
          };
          await connector.mount(mountedRect, fitting);
          if (disposed) {
            return;
          }
          lastMountedRectRef.current = mountedRect;
          if (request.initial && !initialMountDone) {
            initialMountDone = true;
            setHostRectMounted(true);
          }
        }
      } catch (error) {
        if (!disposed) {
          logger.error("FE/terminal-view/native-rdp", "Mount failed", { error });
          if (fitting) {
            toast.error(tCurrent("无法调整远程桌面分辨率。"), String(error));
          }
        }
      } finally {
        pushInFlight = false;
        if (pendingPush && !disposed) {
          void drainPushes();
        }
      }
    };

    const requestPush = (
      generation: number,
      options: { initial?: boolean; refreshDpiScale?: boolean; fitToWindow?: boolean } = {},
    ) => {
      const { initial = false, refreshDpiScale = false, fitToWindow = false } = options;
      if (disposed || (!initial && !initialMountDone && !fitToWindow)) {
        return;
      }
      if (!pendingPush) {
        pendingPush = { initial, generation, refreshDpiScale, fitToWindow };
      } else if (generation >= pendingPush.generation) {
        pendingPush = {
          initial: pendingPush.initial || initial,
          generation,
          refreshDpiScale,
          fitToWindow: pendingPush.fitToWindow || fitToWindow,
        };
      }
      void drainPushes();
    };

    const requestLivePush = (generation: number) => {
      const now = performance.now();
      if (now - lastLivePushAt < NATIVE_RDP_LIVE_LAYOUT_INTERVAL_MS) {
        return;
      }
      lastLivePushAt = now;
      requestPush(generation);
    };

    const resizeUnsubscribe = windowResizeCoordinator.observe(element, (snapshot) => {
      if (
        !isVisibleRef.current
        || !snapshot.sources.some((source) => source !== "move")
      ) {
        return;
      }
      if (snapshot.phase === "resizing") {
        // The coordinator already coalesces sidebar changes to one per frame.
        // A stale HWND can cover the sidebar and receive clicks meant for it.
        if (snapshot.sources.includes("sidebar")) {
          requestPush(snapshot.generation);
        } else {
          requestLivePush(snapshot.generation);
        }
      } else if (snapshot.phase === "idle") {
        requestPush(snapshot.generation, { refreshDpiScale: true });
      }
    });

    const windowUnsubscribe = windowResizeCoordinator.subscribe((snapshot) => {
      if (!isVisibleRef.current || !snapshot.sources.includes("move")) {
        return;
      }
      if (snapshot.phase === "resizing") {
        requestLivePush(snapshot.generation);
      } else if (snapshot.phase === "idle") {
        requestPush(snapshot.generation);
      }
    });

    const fitEvent = getRdpFitWindowEventName(sessionId);
    const fitToWindow = () => requestPush(windowResizeCoordinator.getSnapshot().generation, { fitToWindow: true });
    window.addEventListener(fitEvent, fitToWindow);

    const initialPushFrame = requestAnimationFrame(() => {
      requestPush(windowResizeCoordinator.getSnapshot().generation, { initial: true, refreshDpiScale: true });
    });

    return () => {
      disposed = true;
      setHostRectMounted(false);
      lastMountedRectRef.current = null;
      window.removeEventListener(fitEvent, fitToWindow);
      cancelAnimationFrame(initialPushFrame);
      resizeUnsubscribe();
      windowUnsubscribe();
      void connector.setVisible(false);
    };
  }, [connector, sessionId]);

  useEffect(() => {
    if (!onVisualReady || visualReadyNotifiedRef.current) {
      return;
    }

    const visualReadyStates: NativeRdpStatePayload["state"][] = ["mounted", "visible", "focused", "connected"];
    if (!visualReadyStates.includes(state.state)) {
      return;
    }

    visualReadyNotifiedRef.current = true;
    const rafId = requestAnimationFrame(() => {
      onVisualReady();
    });

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [onVisualReady, state.state]);

  useEffect(() => {
    visualReadyNotifiedRef.current = false;
    hasReachedReadyStateRef.current = initialHasConnectionHistory || initialOverlayMode === "none";
    activationGraceUntilRef.current = initialHasConnectionHistory
      ? performance.now() + REACTIVATION_GRACE_MS
      : 0;
  }, [connector, initialHasConnectionHistory, initialOverlayMode]);

  useEffect(() => {
    if (!initialHasConnectionHistory) {
      return;
    }

    const remaining = activationGraceUntilRef.current - performance.now();
    if (remaining <= 0) {
      return;
    }

    const timerId = window.setTimeout(() => {
      const currentState = stateRef.current;
      if (FAILED_STATES.includes(currentState.state) || DISCONNECTED_STATES.includes(currentState.state)) {
        setOverlayMode("disconnected");
      }
    }, remaining);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [connector, initialHasConnectionHistory]);

  useEffect(() => {
    if (!hostRectMounted || !isVisible) {
      void connector.setVisible(false);
      return;
    }

    const hasOverlay = blockingOverlayVisible
      || state.authenticationWarningVisible
      || overlayMode !== "none"
      || connectionStatus?.phase !== "connected";
    if (hasOverlay) {
      void connector.setVisible(false);
    } else {
      void connector.setVisible(true);
    }
  }, [connectionStatus?.phase, hostRectMounted, isVisible, blockingOverlayVisible, state.authenticationWarningVisible, overlayMode, connector]);

  useEffect(() => {
    if (isVisible) {
      windowResizeCoordinator.requestLayout();
    }
  }, [isVisible]);

  useEffect(() => {
    let animationFrameId: number | null = null;
    let overlayCommandInFlight = false;
    let pendingOverlayRect: NativeHostRect | null | undefined;
    let lastQueuedOverlayKey = "uninitialized";

    const drainOverlayCommands = async () => {
      if (overlayCommandInFlight) {
        return;
      }

      overlayCommandInFlight = true;
      try {
        while (pendingOverlayRect !== undefined) {
          const nextRect = pendingOverlayRect;
          pendingOverlayRect = undefined;
          await connector.setOverlayRect(nextRect);
        }
      } finally {
        overlayCommandInFlight = false;
        if (pendingOverlayRect !== undefined) {
          void drainOverlayCommands().catch((error) => {
            logger.warn("FE/terminal-view/native-rdp", "Failed to drain native menu cutout", { error });
          });
        }
      }
    };

    const queueOverlayRect = (rect: NativeHostRect | null) => {
      const overlayKey = rect
        ? `${rect.x}:${rect.y}:${rect.width}:${rect.height}`
        : "none";
      if (overlayKey === lastQueuedOverlayKey) {
        return;
      }

      lastQueuedOverlayKey = overlayKey;
      pendingOverlayRect = rect;
      void drainOverlayCommands().catch((error) => {
        logger.warn("FE/terminal-view/native-rdp", "Failed to update native menu cutout", { error });
      });
    };

    const applyWebOverlay = () => {
      const hasBlockingOverlay = Boolean(document.body.querySelector([
        "[role='dialog'][data-state='open']",
        "[role='alertdialog'][data-state='open']",
        "[role='dialog']:not([data-state])",
        "[role='alertdialog']:not([data-state])",
      ].join(", ")));
      setBlockingOverlayVisible(hasBlockingOverlay);

      const container = containerRef.current;
      const hostRect = lastMountedRectRef.current;
      const menuBounds = !hasBlockingOverlay && isVisibleRef.current
        ? readMenuOverlayBounds()
        : null;
      const overlayRect = menuBounds && container && hostRect
        ? resolveOverlayScreenRect(menuBounds, container, hostRect)
        : null;
      queueOverlayRect(overlayRect);
    };

    const scheduleOverlayUpdate = () => {
      if (animationFrameId !== null) {
        return;
      }
      animationFrameId = window.requestAnimationFrame(() => {
        animationFrameId = null;
        applyWebOverlay();
      });
    };

    const handleOverlayState = () => {
      scheduleOverlayUpdate();
    };

    const observer = new MutationObserver(scheduleOverlayUpdate);

    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-state", "hidden", "style"],
    });

    scheduleOverlayUpdate();

    window.addEventListener(NATIVE_RDP_OVERLAY_EVENT, handleOverlayState as EventListener);

    return () => {
      window.removeEventListener(NATIVE_RDP_OVERLAY_EVENT, handleOverlayState as EventListener);
      observer.disconnect();
      if (animationFrameId !== null) {
        window.cancelAnimationFrame(animationFrameId);
      }
      setBlockingOverlayVisible(false);
      queueOverlayRect(null);
    };
  }, [connector, isVisible]);

  const handleReconnect = () => {
    if (retrying) {
      return;
    }

    setRetrying(true);
    hasReachedReadyStateRef.current = false;
    setOverlayMode("connecting");
    setState({
      state: "launching",
      detail: t("正在重新连接 Windows 远程桌面。"),
    });
    reconnectSession(sessionId);
  };

  const handleCredentialRetry = (credentials: RdpCredentials) => {
    const store = useTabsStore.getState();
    const currentSession = store.sessions.find((item) => item.id === sessionId);
    if (!currentSession?.config?.rdpConfig || currentSession.connector !== connector) {
      setEditingCredentials(false);
      return;
    }
    store.updateSession(sessionId, {
      config: {
        ...currentSession.config,
        rdpConfig: {
          ...currentSession.config.rdpConfig,
          ...credentials,
          // A shared credential must not override the values just entered.
          // This only changes the in-memory session, never the credential store.
          credentialId: undefined,
        },
      },
    });
    setEditingCredentials(false);
    handleReconnect();
  };

  const authenticationFailed = connectionStatus?.failure?.code === "AUTH_REJECTED";

  return (
    <main
      className="terminal-container relative z-0 h-full min-h-0 w-full min-w-0 overflow-hidden bg-(--terminal-shell) shadow-(--panel-shadow)"
      style={{
        backgroundColor: hasBackgroundImage ? "transparent" : undefined,
      }}
    >
      <div
        ref={containerRef}
        className="absolute inset-0 z-0 overflow-hidden outline-none"
        tabIndex={0}
        onClick={() => void connector.focus()}
      />

      {connectionStatus && !editingCredentials && !state.authenticationWarningVisible ? (
        <ConnectionStatusOverlay
          animatedSessionId={sessionId}
          sessionType="rdp"
          status={connectionStatus}
          protocol="Windows"
          target={session?.config?.rdpConfig?.host
            ? `${session.config.rdpConfig.host}:${session.config.rdpConfig.port || 3389}`
            : hostLabel}
          details={[
            { label: t("身份凭据"), value: session?.config?.rdpConfig?.username || t("交互式登录") }
          ]}
          description={state.detail?.replace(/MsTscAx\s*/gi, "Windows ")}
          onReconnect={authenticationFailed ? () => setEditingCredentials(true) : handleReconnect}
          reconnectLabel={authenticationFailed ? t("修改凭据并重试") : undefined}
        />
      ) : null}

      {editingCredentials && session?.config?.rdpConfig && (
        <RdpCredentialsDialog
          initialUsername={resolveRdpCredential(session.config.rdpConfig).username}
          initialDomain={session.config.rdpConfig.domain}
          onCancel={() => setEditingCredentials(false)}
          onSubmit={handleCredentialRetry}
        />
      )}

      {state.authenticationWarningVisible && (
        <div role="status" aria-live="polite" className="pointer-events-none absolute inset-x-4 bottom-4 z-40 rounded-lg border border-border bg-background px-4 py-3 text-sm shadow-lg">
          {t("请在 Windows 原生认证弹窗中确认后继续连接。")}
        </div>
      )}

    </main>
  );
}
