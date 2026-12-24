import { useEffect, useRef, useCallback, useState, type WheelEvent as ReactWheelEvent } from "react";
import { logger } from "@/lib/logger";
import { registerAiTerminal, publishAiTerminalOutput } from "@/services/aiTerminalBridge";
import { isTakeoverRunning, useAiTakeoverStore } from "@/services/aiTakeoverService";
import { useTabsStore } from "@/store/tabs";
import { DEFAULT_APP_COLOR_PALETTE, useSettingsStore } from "@/store/settings";
import { useSlotConfigStore } from "@/store/slot-config";
import { useHistoryStore } from "@/store/history";
import { getFocusedSession, useFocusedPaneSession, usePanesStore } from "@/store/panes";
import type { ITerminalConnector, SessionConnector } from "@/types/terminal";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon, type ISearchOptions } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { createWrappedTerminalLinkProvider } from "./wrapped-terminal-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { writeText, readText } from "@tauri-apps/plugin-clipboard-manager";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  getResolvedTerminalTheme,
  toXtermTheme,
} from "@/config/themes";
import {
  type BaseSessionViewProps,
  VIEW_CONTAINER_CLASSNAME,
} from "./BaseSessionView";
import { ConnectionStatusOverlay } from "./ConnectionStatusOverlay";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import "@xterm/xterm/css/xterm.css";
import { cn } from "@/lib/utils";
import { IS_ANDROID, IS_MOBILE } from "@/lib/platform";
import { attachTerminalTouchScroll } from "./terminal-touch-scroll";
import { AndroidTerminalControls } from "./AndroidTerminalControls";
import { normalizePasteTextForConnector } from "@/lib/terminal-paste";
import { onTerminalTextInsertionRequested } from "@/lib/terminal-text-insertion";
import { TerminalAutocompleteUI } from "./TerminalAutocompleteUI";
import { AutocompleteTerminalAddon } from "./AutocompleteTerminalAddon";
import { extractTerminalCommand } from "./terminal-command-line";
import {
  getTerminalTimelineWidth,
  TerminalTimeline,
} from "./TerminalTimeline";
import { CommandTimelineController } from "./CommandTimelineController";
import { LongCommandTracker } from "./LongCommandTracker";
import { useI18n } from "@/i18n";
import type { AppColorPalette } from "@/store/settings";
import { handleSshOsc9Notification } from "@/services/terminalNotificationService";
import { onTerminalCommandSubmitted } from "@/lib/terminal-command-events";
import {
  TerminalSearchBar,
  type TerminalSearchOptions,
} from "./TerminalSearchBar";
import { toast } from "@/components/ui/toast";
import {
  globalContainerCache, globalTerminalCache, observeTerminalContainer, OrderedTerminalOutput,
  refreshTerminalViewport, syncTerminalDimensions, type TerminalInstance,
} from "./terminal-runtime";

const DEFAULT_TERMINAL_SEARCH_OPTIONS: TerminalSearchOptions = {
  caseSensitive: false,
  wholeWord: false,
  regex: false,
};
const TERMINAL_SEARCH_DECORATIONS: NonNullable<ISearchOptions["decorations"]> = {
  matchBorder: "#D6A700",
  matchOverviewRuler: "#D6A700",
  activeMatchBorder: "#FF8A00",
  activeMatchColorOverviewRuler: "#FF8A00",
};

function normalizeHttpUrl(value: string) {
  const normalized = value.trim();
  try {
    const url = new URL(normalized);
    return url.protocol === "http:" || url.protocol === "https:"
      ? normalized
      : null;
  } catch {
    return null;
  }
}

interface TerminalLinkOpenRequestDetail {
  url: string;
}

function getTerminalLinkOpenRequestEventName(sessionId: string) {
  return `lazy-term-link-open-request-${sessionId}`;
}

function requestTerminalLinkOpen(sessionId: string, value: string) {
  const url = normalizeHttpUrl(value);
  if (!url) {
    logger.warn("FE/terminal-view/link", "Blocked non-HTTP terminal link");
    return;
  }

  window.dispatchEvent(new CustomEvent<TerminalLinkOpenRequestDetail>(
    getTerminalLinkOpenRequestEventName(sessionId),
    { detail: { url } },
  ));
}

function isXtermMouseReport(data: string) {
  // xterm currently emits application mouse input using either SGR or the
  // legacy DEFAULT encoding. Mouse reports must not be treated as keyboard
  // input, otherwise browsing tmux history immediately jumps to the bottom.
  return /^(?:\x1b\[<\d+;\d+;\d+[Mm])+$/.test(data)
    || data.startsWith("\x1b[M") && Array.from(data.slice(3)).length === 3;
}

function getTerminalSearchOpenEventName(sessionId: string) {
  return `lazy-term-search-open-${sessionId}`;
}

function getTerminalSearchResultsEventName(sessionId: string) {
  return `lazy-term-search-results-${sessionId}`;
}

function shouldBlockIndexedColorChange(data: string): boolean {
  const normalized = data.trim();
  if (!normalized) return false;

  const parts = normalized.split(";");
  for (let index = 1; index < parts.length; index += 2) {
    if (parts[index]?.trim() === "?") {
      return false;
    }
  }

  return true;
}

function shouldBlockNamedColorChange(data: string): boolean {
  return data.trim() !== "?";
}

function hasAnyParam(params: (number | number[])[], targets: Set<number>): boolean {
  return params.some((param) => {
    if (Array.isArray(param)) {
      return param.some((value) => targets.has(value));
    }
    return targets.has(param);
  });
}

function shouldBlockEraseInDisplayDuringTransition(params: (number | number[])[]): boolean {
  const mode = params[0];
  return mode === 2 || mode === 3;
}

const ALTERNATE_SCREEN_PARAMS = new Set([47, 1047, 1049]);
const SYNCHRONIZED_OUTPUT_PARAMS = new Set([2026]);

function clampTerminalFontSize(fontSize: number): number {
  return Math.max(6, Math.min(100, fontSize));
}

function getHexLuminance(color: string): number {
  const normalized = color.replace("#", "").trim();
  if (!/^[\da-f]{6}$/i.test(normalized)) {
    return 1;
  }

  const channels = [0, 2, 4].map((start) => {
    const value = parseInt(normalized.slice(start, start + 2), 16) / 255;
    return value <= 0.03928
      ? value / 12.92
      : Math.pow((value + 0.055) / 1.055, 2.4);
  });

  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}

function resolveAppIsDarkForTerminal(
  appBackgroundColor: "system" | "light" | "dark" | "custom",
  appColorPalette: AppColorPalette,
  systemPrefersDark: boolean
): boolean {
  if (appBackgroundColor === "custom") {
    const color = appColorPalette.color ?? appColorPalette.background ?? appColorPalette.primary ?? DEFAULT_APP_COLOR_PALETTE.color;
    return getHexLuminance(color) <= 0.42;
  }

  return appBackgroundColor === "dark" || (appBackgroundColor === "system" && systemPrefersDark);
}

function isTerminalConnector(connector: SessionConnector | undefined): connector is ITerminalConnector {
  return connector !== undefined && connector.protocol !== "rdp" && connector.protocol !== "vnc";
}

// Pane selection can come from a search field. Check focus again in the animation frame.
function canFocusTerminal(sessionId: string) {
  if (getFocusedSession()?.id !== sessionId) return false;
  const active = document.activeElement;
  if (!active || active.matches(".xterm-helper-textarea")) return true;
  if (active.closest('[data-workspace-visible="false"]')) return true;
  const owner = active.closest<HTMLElement>("[data-view-type][data-session-id]");
  if (owner && owner.dataset.sessionId !== sessionId) return true;
  if (active instanceof HTMLElement && active.isContentEditable) return false;
  return !active.closest('input, textarea, select, [role="textbox"], [role="search"], [role="dialog"], [role="alertdialog"]');
}

export function TerminalViewClass(props: BaseSessionViewProps) {
  const { locale, t } = useI18n();
  const { paneId, sessionId, isVisible = true } = props;
  const acAddonRef = useRef<AutocompleteTerminalAddon | null>(null);
  const timelineRailRef = useRef<HTMLElement | null>(null);
  const [systemPrefersDark, setSystemPrefersDark] = useState(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );

  // Terminal 特有状态
  const isFocusedSession = useFocusedPaneSession() === sessionId;
  const isTakenOver = useAiTakeoverStore((state) => state.sessionId === sessionId && isTakeoverRunning(state.status));
  const reconnectSession = useTabsStore((s) => s.reconnectSession);
  const addHistoryCommand = useHistoryStore((state) => state.addCommand);
  const fontSize = useSettingsStore((state) => state.fontSize);
  const fontFamily = useSettingsStore((state) => state.fontFamily);
  const terminalNormalFontWeight = useSettingsStore((state) => state.terminalNormalFontWeight);
  const terminalBoldFontWeight = useSettingsStore((state) => state.terminalBoldFontWeight);
  const terminalColorScheme = useSettingsStore((state) => state.terminalColorScheme);
  const terminalCursorStyle = useSettingsStore((state) => state.terminalCursorStyle);
  const customThemes = useSettingsStore((state) => state.customThemes);
  const terminalBackgroundMode = useSettingsStore((state) => state.terminalBackgroundMode);
  const terminalBackgroundColor = useSettingsStore((state) => state.terminalBackgroundColor);
  const appBackgroundColor = useSettingsStore((state) => state.appBackgroundColor);
  const appColorPalette = useSettingsStore((state) => state.appColorPalette ?? DEFAULT_APP_COLOR_PALETTE);
  const backgroundImageEnabled = useSettingsStore((state) => state.backgroundImageEnabled);
  const backgroundImage = useSettingsStore((state) => state.backgroundImage);
  const terminalAutocomplete = useSettingsStore((state) => state.terminalAutocomplete);
  const terminalTimelineEnabled = useSettingsStore((state) => state.terminalTimelineEnabled);
  const terminalRightClickBehavior = useSettingsStore((state) => state.terminalRightClickBehavior);
  const [terminalContextMenuOpen, setTerminalContextMenuOpen] = useState(false);
  const [androidTerminal, setAndroidTerminal] = useState<TerminalInstance | null>(null);
  const [pendingTerminalLink, setPendingTerminalLink] = useState<string | null>(null);
  const [terminalSearchOpen, setTerminalSearchOpen] = useState(false);
  const [terminalSearchFocusRequest, setTerminalSearchFocusRequest] = useState(0);
  const [terminalSearchQuery, setTerminalSearchQuery] = useState("");
  const [terminalSearchOptions, setTerminalSearchOptions] = useState<TerminalSearchOptions>(
    DEFAULT_TERMINAL_SEARCH_OPTIONS
  );
  const [terminalSearchResults, setTerminalSearchResults] = useState({
    resultIndex: -1,
    resultCount: 0,
  });
  const [terminalSearchInvalidRegex, setTerminalSearchInvalidRegex] = useState(false);
  const paneFontSizeOverride = usePanesStore((state) => state.paneFontSizeOverrides[paneId]);
  const setPaneFontSizeOverride = usePanesStore((state) => state.setPaneFontSizeOverride);
  const effectiveFontSize = paneFontSizeOverride ?? fontSize;
  const appIsDark = resolveAppIsDarkForTerminal(appBackgroundColor, appColorPalette, systemPrefersDark);

  // 使用全局缓存替代组件级别的 ref，确保切换 tab 时输出历史不丢失
  const containerMap = useRef(globalContainerCache);
  const terminalMap = useRef(globalTerminalCache);
  const lastCommandRef = useRef<string>("");
  const addHistoryCommandRef = useRef(addHistoryCommand);
  const setPaneFontSizeOverrideRef = useRef(setPaneFontSizeOverride);
  const appearanceRef = useRef({
    fontSize: effectiveFontSize,
    fontFamily,
    terminalNormalFontWeight,
    terminalBoldFontWeight,
    terminalColorScheme,
    terminalCursorStyle,
    customThemes,
    terminalBackgroundMode,
    terminalBackgroundColor,
    appIsDark,
    hasBackgroundImage: !!(backgroundImageEnabled && backgroundImage),
    locale,
  });

  const activeSession = useTabsStore((state) => state.sessions.find((session) => session.id === sessionId));
  const activeConnector = isTerminalConnector(activeSession?.connector) ? activeSession.connector : undefined;
  const isInteractiveStartup = activeSession?.type === "local" && activeSession.config?.interactiveStartup;
  const hasBackgroundImage = backgroundImageEnabled && !!backgroundImage;

  addHistoryCommandRef.current = addHistoryCommand;
  setPaneFontSizeOverrideRef.current = setPaneFontSizeOverride;
  appearanceRef.current = {
    fontSize: effectiveFontSize,
    fontFamily,
    terminalNormalFontWeight,
    terminalBoldFontWeight,
    terminalColorScheme,
    terminalCursorStyle,
    customThemes,
    terminalBackgroundMode,
    terminalBackgroundColor,
    appIsDark,
    hasBackgroundImage: !!hasBackgroundImage,
    locale,
  };

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemPrefersDark(event.matches);
    };

    setSystemPrefersDark(media.matches);
    media.addEventListener("change", handleChange);

    return () => {
      media.removeEventListener("change", handleChange);
    };
  }, []);

  useEffect(() => {
    const eventName = getTerminalLinkOpenRequestEventName(sessionId);
    const handleRequest = (event: Event) => {
      const detail = (event as CustomEvent<TerminalLinkOpenRequestDetail>).detail;
      if (detail?.url) {
        setPendingTerminalLink(detail.url);
      }
    };

    window.addEventListener(eventName, handleRequest);
    return () => window.removeEventListener(eventName, handleRequest);
  }, [sessionId]);

  const confirmTerminalLinkOpen = useCallback(() => {
    const url = pendingTerminalLink;
    if (!url) return;

    setPendingTerminalLink(null);
    void openUrl(url).catch((error) => {
      logger.error("FE/terminal-view/link", "Failed to open terminal link", { error });
      toast.error(t("无法使用默认浏览器打开链接。"));
    });
  }, [pendingTerminalLink, t]);

  const setTimelineRail = useCallback((element: HTMLElement | null) => {
    timelineRailRef.current = element;
    terminalMap.current.get(sessionId)?.timeline.attachRail(element);
  }, [sessionId]);

  // 激活终端 & 调整自适应大小
  const activateTerminal = useCallback(
    function activateTerminalInternal(
      targetSessionId?: string | null,
      // Android WebView can open the IME when the hidden xterm textarea gains focus.
      requireFocus: boolean = !IS_ANDROID,
      showLatest: boolean = false,
      retryCount: number = 0
    ) {
      if (!targetSessionId) return;
      const instance = terminalMap.current.get(targetSessionId);
      const container = containerMap.current.get(targetSessionId);

      if (instance && container && instance.visible) {
        requestAnimationFrame(() => {
          try {
            if (!instance.visible || terminalMap.current.get(targetSessionId) !== instance) return;
            const hasLayoutSize = container.clientWidth > 0 && container.clientHeight > 0;

            if (hasLayoutSize) {
              syncTerminalDimensions(instance);
            }

            if (requireFocus && canFocusTerminal(targetSessionId)) {
              instance.terminal.focus();
              const helperTextarea = container.querySelector<HTMLTextAreaElement>(
                ".xterm-helper-textarea"
              );
              helperTextarea?.focus();
            }

            if (showLatest && hasLayoutSize) instance.terminal.scrollToBottom();

            if (!hasLayoutSize && retryCount < 6) {
              window.setTimeout(() => {
                activateTerminalInternal(targetSessionId, requireFocus, showLatest, retryCount + 1);
              }, 50);
            }
          } catch (error) {
            logger.warn("FE/terminal-view/activate", "Terminal activate failed", { error });
          }
        });
      }
    },
    []
  );

  // 初始化终端核心逻辑
  useEffect(() => {
    if (!sessionId || !activeConnector) return;

    const connector = activeConnector;
    const containerEl = containerMap.current.get(sessionId);
    if (!containerEl) return;

    const existingInstance = terminalMap.current.get(sessionId);
    if (IS_ANDROID && existingInstance) setAndroidTerminal(existingInstance);
    if (existingInstance?.connector === connector) {
      existingInstance.visible = isVisible;
      acAddonRef.current = existingInstance.acAddon ?? null;
      existingInstance.timeline.attachRail(timelineRailRef.current);
      if (isVisible) {
        activateTerminal(sessionId);
      }
      return;
    }

    let isMounted = true;
    let tempBuffer = "";
    let currentTermInstance: TerminalInstance | null = null;
    let isCurrentConnector = true;

    const setupEarlyListener = async () => {
      return await connector.onData((data) => {
        if (!isCurrentConnector) return;
        publishAiTerminalOutput(sessionId, connector, data);
        if (currentTermInstance) {
          currentTermInstance.output.write(data);
        } else {
          tempBuffer += data;
        }
      });
    };

    const unsubPromise = setupEarlyListener().catch((error) => {
      if (isMounted) logger.error("FE/terminal-view/listen", "Terminal listener failed", { error });
    });

    const dataUnsubscribe = () => {
      if (!isCurrentConnector) return;
      isCurrentConnector = false;
      void unsubPromise.then((unsub) => unsub?.()).catch((error) => {
        logger.warn("FE/terminal-view/listen", "Terminal listener cleanup failed", { error });
      });
    };

    const canInitializeTerminal = () => connector.isConnected || (
      connector.protocol === "local" && useTabsStore.getState().sessions.some((session) => (
        session.id === sessionId && session.connector === connector
        && session.connectionStatus.disconnectCause === "local-exited"
      ))
    );
    const initTerminal = async () => {
      while (!canInitializeTerminal() && isMounted) {
        const session = useTabsStore.getState().sessions.find((item) => item.id === sessionId);
        if (!session || session.connector !== connector || session.connectionStatus.terminal) return;
        await new Promise((r) => setTimeout(r, 100));
      }

      if (!isMounted || !canInitializeTerminal()) return;

      // Connector 切换 (降级/重连) 处理
      if (existingInstance) {

        logger.debug("FE/terminal-view/connector", `Connector changed: ${sessionId}`);

        existingInstance.dataUnsubscribe?.();
        existingInstance.inputDisposable?.dispose();
        // 复用终端保留历史，但旧连接的鼠标上报模式不能带入新 PTY。
        // 通过输出队列确保重置位于旧输出之后、新连接（含 tmux）的初始化之前。
        // CAN 先取消断线时可能未接收完整的转义序列；仅重置鼠标模式，不清屏。
        existingInstance.output.write("\x18\x1b[?9;1000;1002;1003;1006;1016l");
        const restartingLocal = existingInstance.connector?.protocol === "local" && connector.protocol === "local";
        existingInstance.connector = connector;
        existingInstance.visible = isVisible;
        existingInstance.termState.lastSentConnector = undefined;
        existingInstance.termState.lastSentCols = undefined;
        existingInstance.termState.lastSentRows = undefined;
        existingInstance.termState.lastRemoteResizeAt = undefined;

        const persistentSsh = connector.protocol === "ssh"
          && (connector.isTmuxPersistenceActive?.() || connector.getActiveAgentId?.());
        const filterTransition = !persistentSsh && !isInteractiveStartup;
        // 附着后程序可能立即重绘，不能拦截清屏、光标定位或备用屏幕切换。
        existingInstance.termState.isTransitioning = filterTransition;
        if (existingInstance.termState.timeoutId) {
          clearTimeout(existingInstance.termState.timeoutId);
          existingInstance.termState.timeoutId = undefined;
        }
        if (filterTransition) {
          existingInstance.termState.timeoutId = window.setTimeout(() => {
            existingInstance.termState.isTransitioning = false;
          }, 2000);

          existingInstance.output.write(
            restartingLocal ? "\r\n" : connector.protocol === "serial"
              ? [
                  "\r\n",
                  `\x1b[33m${t("串口正在重新连接...")}\x1b[0m`,
                  "\r\n\r\n",
                ].join("")
              : [
                  "\r\n",
                  `\x1b[33m${t("SSH 已断开，已切换到本地终端。")}\x1b[0m`,
                  `\r\n\x1b[90m${t("之前的 SSH 输出已保留。")}\x1b[0m`,
                  "\r\n\r\n",
                ].join("")
          );
        }

        currentTermInstance = existingInstance;
        existingInstance.dataUnsubscribe = dataUnsubscribe;
        existingInstance.inputDisposable = existingInstance.terminal.onData((data) => {
          existingInstance.writeInput(connector, data);
        });

        if (tempBuffer) {
          existingInstance.output.write(tempBuffer);
          tempBuffer = "";
        }

        if (isVisible) {
          activateTerminal(sessionId);
        }
        return;
      }

      // 创建全新 Terminal 实例
      const termState: TerminalInstance["termState"] = {
        isTransitioning: false,
        timeoutId: undefined,
      };

      const {
        fontSize: nextFontSize,
        fontFamily: nextFontFamily,
        terminalNormalFontWeight: nextTerminalNormalFontWeight,
        terminalBoldFontWeight: nextTerminalBoldFontWeight,
        terminalColorScheme: nextTerminalColorScheme,
        terminalCursorStyle: nextTerminalCursorStyle,
        customThemes: nextCustomThemes,
        terminalBackgroundMode: nextTerminalBackgroundMode,
        terminalBackgroundColor: nextTerminalBackgroundColor,
        appIsDark: nextAppIsDark,
        hasBackgroundImage: nextHasBackgroundImage,
        locale: nextLocale,
      } = appearanceRef.current;
      const colorScheme = getResolvedTerminalTheme(
        nextTerminalColorScheme,
        nextCustomThemes,
        nextTerminalBackgroundMode,
        nextTerminalBackgroundColor,
        nextAppIsDark
      );
      const term = new Terminal({
        fontFamily: nextFontFamily,
        fontSize: nextFontSize,
        fontWeight: nextTerminalNormalFontWeight,
        fontWeightBold: nextTerminalBoldFontWeight,
        cursorBlink: true,
        cursorStyle: nextTerminalCursorStyle,
        scrollback: 10000,
        // xterm 也会把鼠标报告视作用户输入；回到底部由 writeInput 仅对实际输入处理。
        scrollOnUserInput: false,
        allowProposedApi: true,
        allowTransparency: true,
        linkHandler: {
          activate: (_event, url) => requestTerminalLinkOpen(sessionId, url),
        },
        theme: toXtermTheme(colorScheme),
      });

      let tmuxHistoryBrowsing = false;
      let tmuxInputRecoveryPending = false;
      const queuedTmuxInputs: Array<{ connector: ITerminalConnector; data: string }> = [];
      const isActiveTmuxConnector = (candidate: ITerminalConnector) =>
        candidate.protocol === "ssh" && candidate.isTmuxPersistenceActive?.() === true;
      const writeInput = (inputConnector: ITerminalConnector, data: string) => {
        if (
          isActiveTmuxConnector(inputConnector)
          && term.modes.mouseTrackingMode !== "none"
          && isXtermMouseReport(data)
        ) {
          inputConnector.write(data);
          return;
        }

        const buffer = term.buffer.active;
        if (buffer.viewportY < buffer.baseY) {
          term.scrollToBottom();
        }

        if (tmuxInputRecoveryPending) {
          queuedTmuxInputs.push({ connector: inputConnector, data });
          return;
        }

        if (
          !tmuxHistoryBrowsing
          || !isActiveTmuxConnector(inputConnector)
          || !inputConnector.exitTmuxCopyMode
        ) {
          if (!isActiveTmuxConnector(inputConnector)) {
            tmuxHistoryBrowsing = false;
          }
          inputConnector.write(data);
          return;
        }

        tmuxHistoryBrowsing = false;
        tmuxInputRecoveryPending = true;
        void inputConnector.exitTmuxCopyMode()
          .catch((error) => {
            logger.warn(
              "FE/terminal-view/tmux-copy-mode",
              "Failed to exit tmux copy mode before input; writing to the PTY anyway",
              { error },
            );
          })
          .finally(() => {
            tmuxInputRecoveryPending = false;
            inputConnector.write(data);
            const queuedInputs = queuedTmuxInputs.splice(0);
            for (const queuedInput of queuedInputs) {
              queuedInput.connector.write(queuedInput.data);
            }
          });
      };

      let synchronizedOutputRefreshFrameId: number | null = null;

      term.parser.registerEscHandler({ final: "c" }, () => {
        if (termState.isTransitioning) return true;
        return false;
      });

      term.parser.registerCsiHandler({ final: "J" }, (params) => {
        if (termState.isTransitioning && shouldBlockEraseInDisplayDuringTransition(params)) return true;
        return false;
      });

      term.parser.registerCsiHandler({ final: "H" }, () => {
        if (termState.isTransitioning) return true;
        return false;
      });

      term.parser.registerCsiHandler({ final: "f" }, () => {
        if (termState.isTransitioning) return true;
        return false;
      });

      term.parser.registerCsiHandler({ final: "d" }, () => {
        if (termState.isTransitioning) return true;
        return false;
      });

      term.parser.registerCsiHandler({ prefix: "?", final: "h" }, (params) => {
        if (termState.isTransitioning && hasAnyParam(params, ALTERNATE_SCREEN_PARAMS)) return true;
        return false;
      });

      term.parser.registerCsiHandler({ prefix: "?", final: "l" }, (params) => {
        if (termState.isTransitioning && hasAnyParam(params, ALTERNATE_SCREEN_PARAMS)) return true;
        return false;
      });

      const synchronizedOutputEndDisposable = term.parser.registerCsiHandler(
        { prefix: "?", final: "l" },
        (params) => {
          if (!hasAnyParam(params, SYNCHRONIZED_OUTPUT_PARAMS)) return false;

          const buffer = term.buffer.active;
          if (buffer.viewportY >= buffer.baseY || synchronizedOutputRefreshFrameId !== null) {
            return false;
          }

          // 使用 DEC 2026 的 TUI 会用同步输出包裹界面重绘。xterm 在同步期间会缓存
          // 滚动触发的刷新请求，因此用户查看历史内容时可能暂时看到未绘制的行。
          // 等结束序列完成解析后刷新整个 viewport，不改变当前滚动位置。
          synchronizedOutputRefreshFrameId = window.requestAnimationFrame(() => {
            synchronizedOutputRefreshFrameId = null;
            refreshTerminalViewport(term);
          });
          return false;
        },
      );

      const longCommandTracker = new LongCommandTracker(sessionId);
      const parserDisposables = [
        synchronizedOutputEndDisposable,
        term.parser.registerOscHandler(4, (data) => shouldBlockIndexedColorChange(data)),
        term.parser.registerOscHandler(9, (data) => {
          if (handleSshOsc9Notification(sessionId, data)) {
            longCommandTracker.handleTuiNotification();
          }
          return true;
        }),
        term.parser.registerOscHandler(10, (data) => shouldBlockNamedColorChange(data)),
        term.parser.registerOscHandler(11, (data) => shouldBlockNamedColorChange(data)),
        term.parser.registerOscHandler(12, (data) => shouldBlockNamedColorChange(data)),
        term.parser.registerOscHandler(104, () => true),
        term.parser.registerOscHandler(110, () => true),
        term.parser.registerOscHandler(111, () => true),
        term.parser.registerOscHandler(112, () => true),
      ];

      const fitAddon = new FitAddon();
      term.loadAddon(fitAddon);

      const searchAddon = new SearchAddon();
      term.loadAddon(searchAddon);
      const searchResultsDisposable = searchAddon.onDidChangeResults((results) => {
        window.dispatchEvent(new CustomEvent(getTerminalSearchResultsEventName(sessionId), {
          detail: results,
        }));
      });

      // 优先识别 TUI 主动换行的完整地址，再回退到普通链接识别。
      parserDisposables.push(term.registerLinkProvider(createWrappedTerminalLinkProvider(
        term,
        (_event, url) => requestTerminalLinkOpen(sessionId, url),
      )));
      const webLinksAddon = new WebLinksAddon((_event, url) => {
        requestTerminalLinkOpen(sessionId, url);
      });
      term.loadAddon(webLinksAddon);

      let acAddon: AutocompleteTerminalAddon | null = null;
      if (useSettingsStore.getState().terminalAutocomplete) {
        acAddon = new AutocompleteTerminalAddon(
           sessionId,
           (text) => {
              const currentConnector = currentTermInstance?.connector;
              if (currentTermInstance && currentConnector) {
                 currentTermInstance.writeInput(currentConnector, text);
              }
           }
        );
        term.loadAddon(acAddon);
        acAddonRef.current = acAddon;
      }

      let webglAddon: WebglAddon | null = null;
      const shouldUseWebgl = !nextHasBackgroundImage;
      if (shouldUseWebgl) {
        try {
          webglAddon = new WebglAddon();
          term.loadAddon(webglAddon);
        } catch (e) {
          logger.warn("FE/terminal-view/webgl", "WebGL failed during init", { e });
          webglAddon = null;
        }
      }

      term.open(containerEl);
      // xterm focuses its textarea on mousedown, including compatibility mouse
      // events after touch. Only the keyboard button opts it into soft input.
      const androidInput = IS_ANDROID ? term.textarea : undefined;
      const disableSoftInput = () => {
        if (androidInput) androidInput.inputMode = "none";
      };
      disableSoftInput();
      androidInput?.addEventListener("blur", disableSoftInput);
      // 缓存终端会在组件重挂载时移动到新容器，鼠标监听必须跟随终端元素。
      const terminalElement = term.element!;
      const output = new OrderedTerminalOutput(term);
      const timeline = new CommandTimelineController(term);
      parserDisposables.push(
        term.parser.registerOscHandler(633, (data) => {
          timeline.handleShellIntegration(data);
          longCommandTracker.handleShellIntegration(data);
          return true;
        })
      );
      timeline.setAppearance({
        fontFamily: nextFontFamily,
        fontSize: nextFontSize,
        fontWeight: nextTerminalNormalFontWeight,
        locale: nextLocale,
      });
      timeline.setEnabled(useSettingsStore.getState().terminalTimelineEnabled);
      timeline.attachRail(timelineRailRef.current);

      const handleWheel = (e: WheelEvent) => {
        if (e.ctrlKey) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }

        const currentConnector = terminalMap.current.get(sessionId)?.connector;
        if (
          e.deltaY < 0
          && currentConnector
          && isActiveTmuxConnector(currentConnector)
          && term.modes.mouseTrackingMode !== "none"
        ) {
          tmuxHistoryBrowsing = true;
        }
      };

      const replayedMouseEvents = new WeakSet<MouseEvent>();
      let localSshSelectionActive = false;
      let pendingSshMouseDown: {
        target: Element;
        init: MouseEventInit;
        clientX: number;
        clientY: number;
      } | null = null;
      const toMouseEventInit = (event: MouseEvent, shiftKey = event.shiftKey): MouseEventInit => ({
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        detail: event.detail,
        screenX: event.screenX,
        screenY: event.screenY,
        clientX: event.clientX,
        clientY: event.clientY,
        ctrlKey: event.ctrlKey,
        altKey: event.altKey,
        shiftKey,
        metaKey: event.metaKey,
        button: event.button,
        buttons: event.buttons,
        relatedTarget: event.relatedTarget,
      });
      const dispatchReplayedMouseEvent = (
        target: Element | Document,
        type: "mousedown" | "mousemove" | "mouseup",
        init: MouseEventInit,
      ) => {
        const replayedEvent = new MouseEvent(type, init);
        replayedMouseEvents.add(replayedEvent);
        target.dispatchEvent(replayedEvent);
      };
      const handleSshMouseDown = (event: MouseEvent) => {
        if (
          event.button !== 0 && event.button !== 2
          || replayedMouseEvents.has(event)
          || term.modes.mouseTrackingMode === "none"
        ) {
          return;
        }

        const currentSession = useTabsStore.getState().sessions.find(
          (candidate) => candidate.id === sessionId,
        );
        if (currentSession?.type !== "ssh") {
          return;
        }

        if (event.button === 2) {
          // 右键粘贴/菜单由 LazyTerm 的 contextmenu 处理，不能先把 mousedown 发给 tmux。
          if (currentSession.sshTmuxPersistenceActive) event.stopImmediatePropagation();
          return;
        }

        if (event.shiftKey) {
          return;
        }

        const target = event.target;
        if (!(target instanceof Element)) {
          return;
        }

        // 远端 TUI 的鼠标模式也可能由手动启动的 tmux 或 Codex CLI 开启，
        // 不能只依据 LazyTerm 的 tmux 持久化标记。先暂存单击：
        // 拖动/双击走 xterm 本地选择，单击仍转发给远端并保留链接激活。
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.detail > 1) {
          pendingSshMouseDown = null;
          localSshSelectionActive = true;
          selectionGestureActive = true;
          dispatchReplayedMouseEvent(terminalElement, "mousedown", toMouseEventInit(event, true));
          return;
        }

        pendingSshMouseDown = {
          target,
          init: toMouseEventInit(event),
          clientX: event.clientX,
          clientY: event.clientY,
        };
      };
      const handleSshMouseMove = (event: MouseEvent) => {
        if (replayedMouseEvents.has(event)) return;
        const pending = pendingSshMouseDown;
        if (!localSshSelectionActive) {
          if (
            !pending
            || Math.abs(event.clientX - pending.clientX) < 3
              && Math.abs(event.clientY - pending.clientY) < 3
          ) {
            return;
          }

          pendingSshMouseDown = null;
          localSshSelectionActive = true;
          selectionGestureActive = true;
          // TUI output may replace the original hit target before dragging starts.
          dispatchReplayedMouseEvent(terminalElement, "mousedown", {
            ...pending.init,
            shiftKey: true,
          });
        }

        // xterm installs selection move/up listeners on document. Deliver the
        // entire local gesture there, without letting the original events reach
        // remote mouse handlers or be stopped by an intermediate UI element.
        event.preventDefault();
        event.stopImmediatePropagation();
        dispatchReplayedMouseEvent(document, "mousemove", toMouseEventInit(event, true));
      };
      const handleSshMouseUp = (event: MouseEvent) => {
        if (event.button !== 0 || replayedMouseEvents.has(event)) {
          return;
        }

        if (localSshSelectionActive) {
          localSshSelectionActive = false;
          event.preventDefault();
          event.stopImmediatePropagation();
          dispatchReplayedMouseEvent(document, "mouseup", toMouseEventInit(event, true));
          // This gesture owns mouseup and suppresses its original propagation.
          // Complete copying here, after xterm has finalized the local selection,
          // rather than relying on a separate listener or a later timer.
          finishSelectionGesture();
          return;
        }
        if (!pendingSshMouseDown) return;

        const pending = pendingSshMouseDown;
        pendingSshMouseDown = null;
        event.preventDefault();
        event.stopImmediatePropagation();
        dispatchReplayedMouseEvent(pending.target, "mousedown", pending.init);
        dispatchReplayedMouseEvent(pending.target, "mouseup", toMouseEventInit(event));
      };

      let selectionGestureActive = false;
      let selectionCopyDisposed = false;
      let selectionCopyTimeoutId: number | undefined;
      const copySelectedText = (manualSelection = false) => {
        const searchActive = terminalMap.current.get(sessionId)?.searchActive ?? false;
        if (
          selectionCopyDisposed
          || !useSettingsStore.getState().copyOnSelect
          || searchActive && !manualSelection
          || !term.hasSelection()
        ) return;

        const text = term.getSelection();
        // A long press on empty grid cells also exposes the Android paste action.
        if (IS_ANDROID && !text) return;
        void writeText(text).catch((error) => {
          logger.error("FE/terminal-view/selection", "Failed to write to clipboard", { error });
        });
      };
      const handleSelectionMouseDown = (event: MouseEvent) => {
        if (event.button === 0 && !replayedMouseEvents.has(event)) {
          selectionGestureActive = true;
        }
      };
      const finishSelectionGesture = () => {
        window.clearTimeout(selectionCopyTimeoutId);
        selectionCopyTimeoutId = undefined;
        selectionGestureActive = false;
        copySelectedText(true);
      };
      const handleSelectionMouseUp = (event: MouseEvent) => {
        if (event.button !== 0 || !selectionGestureActive || replayedMouseEvents.has(event)) return;

        // Wait for xterm and tmux event replay to finish updating the selection.
        // Capture the release even outside the terminal or when propagation stops.
        window.clearTimeout(selectionCopyTimeoutId);
        selectionCopyTimeoutId = window.setTimeout(finishSelectionGesture, 0);
      };
      const selectionDisposable = term.onSelectionChange(() => {
        // Mouse selection is copied once on release, including reselecting the
        // same range. Programmatic search selections must not overwrite the clipboard.
        if (!selectionGestureActive) copySelectedText();
      });

      terminalElement.addEventListener("mousedown", handleSelectionMouseDown, { capture: true });
      document.addEventListener("mouseup", handleSelectionMouseUp, { capture: true });
      terminalElement.addEventListener("wheel", handleWheel, {
        passive: false,
        capture: true,
      });
      terminalElement.addEventListener("mousedown", handleSshMouseDown, { capture: true });
      const touchScroll = IS_MOBILE && !IS_ANDROID ? attachTerminalTouchScroll(term) : undefined;
      document.addEventListener("mousemove", handleSshMouseMove, { capture: true });
      document.addEventListener("mouseup", handleSshMouseUp, { capture: true });

      const inputDisposable = term.onData((data) => {
        writeInput(connector, data);
      });

      const unsubscribeCommandSubmitted = onTerminalCommandSubmitted(
        sessionId,
        ({ command }) => longCommandTracker.record(command),
      );
      const keyDisposable = term.onKey(({ domEvent }) => {
        if (domEvent.key === "Enter") {
          const buffer = term.buffer.active;
          const submittedLine = buffer.cursorY + buffer.baseY;
          const line = buffer.getLine(submittedLine);

          if (line) {
            const rawText = line.translateToString(true);
            const command = extractTerminalCommand(rawText);
            longCommandTracker.record(command);

            if (command && command.length > 0) {
              timeline.record(command, Date.now(), submittedLine, rawText);

              if (command !== lastCommandRef.current) {
                addHistoryCommandRef.current(command);
                lastCommandRef.current = command;
              }
            }
          } else {
            longCommandTracker.record("");
          }
        }
      });

      term.attachCustomKeyEventHandler((event) => {
        if (event.type !== "keydown") {
          return true;
        }

        const key = event.key.toLowerCase();
        if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && key === "f") {
          event.preventDefault();
          window.dispatchEvent(new Event(getTerminalSearchOpenEventName(sessionId)));
          return false;
        }

        if (!event.ctrlKey || !event.shiftKey) {
          return true;
        }

        if (key === "c") {
          if (!term.hasSelection()) {
            return true;
          }

          event.preventDefault();
          void writeText(term.getSelection()).catch((error) => {
            logger.error("FE/terminal-view/clipboard", "Copy shortcut failed", { error });
          });
          return false;
        }

        if (key === "v") {
          event.preventDefault();
          void readText()
            .then((text) => {
              const currentInstance = terminalMap.current.get(sessionId);
              const currentConnector = currentInstance?.connector ?? connector;
              if (text && currentConnector) {
                (currentInstance?.terminal ?? term).paste(
                  normalizePasteTextForConnector(text, currentConnector.protocol)
                );
              }
            })
            .catch((error) => {
              logger.error("FE/terminal-view/clipboard", "Paste shortcut failed", { error });
            });
          return false;
        }

        return true;
      });

      const instance: TerminalInstance = {
        terminal: term,
        output,
        fitAddon,
        searchAddon,
        searchResultsDisposable,
        searchActive: false,
        onTouchSelection: IS_ANDROID ? (phase) => {
          if (phase === "copy") finishSelectionGesture();
          else selectionGestureActive = phase === "start";
        } : undefined,
        resizeUnsubscribe: () => undefined,
        timeline,
        longCommandTracker,
        connector,
        writeInput,
        inputDisposable,
        parserDisposables,
        dataUnsubscribe,
        termState,
        webglAddon,
        acAddon,
        visible: isVisible,

        dispose: () => {
          touchScroll?.dispose();
          androidInput?.removeEventListener("blur", disableSoftInput);
          selectionCopyDisposed = true;
          window.clearTimeout(selectionCopyTimeoutId);
          terminalElement.removeEventListener("mousedown", handleSelectionMouseDown, { capture: true });
          document.removeEventListener("mouseup", handleSelectionMouseUp, { capture: true });
          instance.dataUnsubscribe?.();
          unsubscribeCommandSubmitted();
          terminalElement.removeEventListener("wheel", handleWheel, { capture: true });
          terminalElement.removeEventListener("mousedown", handleSshMouseDown, { capture: true });
          document.removeEventListener("mousemove", handleSshMouseMove, { capture: true });
          document.removeEventListener("mouseup", handleSshMouseUp, { capture: true });
          instance.inputDisposable?.dispose();
          parserDisposables.forEach((disposable) => disposable.dispose());
          keyDisposable.dispose();
          selectionDisposable.dispose();
          instance.resizeUnsubscribe();
          if (termState.timeoutId) clearTimeout(termState.timeoutId);
          if (synchronizedOutputRefreshFrameId !== null) {
            window.cancelAnimationFrame(synchronizedOutputRefreshFrameId);
          }
          instance.webglAddon?.dispose();
          if (instance.acAddon) instance.acAddon.dispose();
          searchResultsDisposable.dispose();
          searchAddon.dispose();
          timeline.dispose();
          longCommandTracker.dispose();
          output.dispose();
          term.dispose();
        },
      };

      instance.resizeUnsubscribe = observeTerminalContainer(instance, containerEl);

      terminalMap.current.set(sessionId, instance);
      if (IS_ANDROID) setAndroidTerminal(instance);
      const unregisterAiTerminal = registerAiTerminal(sessionId, {
        connector: () => instance.connector,
        isAlternateScreen: () => term.buffer.active.type === "alternate",
        read: () => {
          const buffer = term.buffer.active;
          const lines: string[] = [];
          for (let index = Math.max(0, buffer.length - 120); index < buffer.length; index += 1) {
            lines.push(buffer.getLine(index)?.translateToString(true) ?? "");
          }
          return lines.join("\n").slice(-12000);
        },
      });
      const disposeTerminal = instance.dispose;
      instance.dispose = () => { unregisterAiTerminal(); disposeTerminal(); };

      currentTermInstance = instance;
      if (tempBuffer) {
        output.write(tempBuffer);
        tempBuffer = "";
      }

      if (isVisible) {
        activateTerminal(sessionId);
      }
    };

    initTerminal();

    return () => {
      isMounted = false;
      if (!currentTermInstance) dataUnsubscribe();
    };
  }, [sessionId, activeConnector, activateTerminal, isVisible, isInteractiveStartup]);

  // 监听设置变化
  useEffect(() => {
    const colorScheme = getResolvedTerminalTheme(
      terminalColorScheme,
      customThemes,
      terminalBackgroundMode,
      terminalBackgroundColor,
      appIsDark
    );
    const instance = terminalMap.current.get(sessionId);
    if (!instance) {
      return;
    }

    const { terminal } = instance;
    const nextFontSize = effectiveFontSize;

    terminal.options.fontSize = nextFontSize;
    terminal.options.fontFamily = fontFamily;
    terminal.options.fontWeight = terminalNormalFontWeight;
    terminal.options.fontWeightBold = terminalBoldFontWeight;
    terminal.options.cursorStyle = terminalCursorStyle;
    terminal.options.theme = toXtermTheme(colorScheme);
    instance.timeline.setAppearance({
      fontFamily,
      fontSize: nextFontSize,
      fontWeight: terminalNormalFontWeight,
      locale,
    });
    instance.timeline.setEnabled(terminalTimelineEnabled);
    const shouldUseWebgl = !hasBackgroundImage;
    if (shouldUseWebgl && !instance.webglAddon) {
      try {
        const addon = new WebglAddon();
        terminal.loadAddon(addon);
        instance.webglAddon = addon;
      } catch (e) {
        logger.warn("FE/terminal-view/webgl", "WebGL failed during settings update", { e });
        instance.webglAddon = null;
      }
    }
    if (!shouldUseWebgl && instance.webglAddon) {
      instance.webglAddon.dispose();
      instance.webglAddon = null;
    }

    if (terminalAutocomplete && !instance.acAddon) {
      const acAddon = new AutocompleteTerminalAddon(
        sessionId,
        (text) => {
          if (instance.connector) {
            instance.writeInput(instance.connector, text);
          }
        }
      );
      terminal.loadAddon(acAddon);
      instance.acAddon = acAddon;
      acAddonRef.current = acAddon;
    } else if (!terminalAutocomplete && instance.acAddon) {
      instance.acAddon.dispose();
      instance.acAddon = null;
      acAddonRef.current = null;
    }

    if (isVisible && instance.visible) {
      requestAnimationFrame(() => {
        try {
          syncTerminalDimensions(instance);
          if (!IS_ANDROID && instance.visible && canFocusTerminal(sessionId)) terminal.focus();
        } catch (e) {
          logger.warn("FE/terminal-view/fit", "Terminal fit failed after settings change", { e });
        }
      });
    }
  }, [effectiveFontSize, fontFamily, terminalNormalFontWeight, terminalBoldFontWeight, terminalColorScheme, terminalCursorStyle, customThemes, terminalBackgroundMode, terminalBackgroundColor, appBackgroundColor, appIsDark, systemPrefersDark, sessionId, hasBackgroundImage, terminalAutocomplete, terminalTimelineEnabled, locale, isVisible]);

  // 标签页切换激活
  useEffect(() => {
    const instance = terminalMap.current.get(sessionId);
    if (instance) {
      instance.visible = isVisible;
      if (!isVisible) {
        return;
      }
    }

    if (isVisible) {
      activateTerminal(sessionId);
    }
  }, [sessionId, isVisible, isFocusedSession, activateTerminal]);

  useEffect(() => {
    if (isVisible && isFocusedSession && isTakenOver) {
      activateTerminal(sessionId, false, true);
    }
  }, [sessionId, isVisible, isFocusedSession, isTakenOver, activateTerminal]);

  useEffect(() => {
    const handler = () => {
      if (isVisible) activateTerminal(sessionId);
    };
    window.addEventListener("lazy-term-focus", handler);
    return () => window.removeEventListener("lazy-term-focus", handler);
  }, [sessionId, isVisible, activateTerminal]);

  useEffect(() => onTerminalTextInsertionRequested(sessionId, ({ text }) => {
    const instance = terminalMap.current.get(sessionId);
    const currentConnector = instance?.connector;
    if (!instance || !currentConnector?.isConnected) return false;

    try {
      instance.terminal.paste(
        normalizePasteTextForConnector(text, currentConnector.protocol),
      );
      activateTerminal(sessionId);
      return true;
    } catch (error) {
      logger.error("FE/terminal-view/insertion", "Failed to insert text into terminal", {
        error,
        sessionId,
      });
      return false;
    }
  }), [activateTerminal, sessionId]);

  useEffect(() => {
    const handler = () => {
      if (isVisible) activateTerminal(sessionId);
    };
    window.addEventListener("focus", handler);
    return () => window.removeEventListener("focus", handler);
  }, [sessionId, isVisible, activateTerminal]);

  // 窗口可见性改变激活
  useEffect(() => {
    const handler = () => {
      if (isVisible && document.visibilityState === "visible") {
        activateTerminal(sessionId);
      }
    };
    document.addEventListener("visibilitychange", handler);
    return () => document.removeEventListener("visibilitychange", handler);
  }, [sessionId, isVisible, activateTerminal]);

  // 窗口缩放调整终端尺寸
  useEffect(() => {
    const handler = () => {
      if (isVisible) activateTerminal(sessionId, false);
    };
    window.addEventListener("resize", handler);
    return () => window.removeEventListener("resize", handler);
  }, [sessionId, isVisible, activateTerminal]);

  // 监听侧边栏折叠状态变化
  const leftSlotCollapsed = useSlotConfigStore((state) => state.currentConfig.left.collapsed);
  const rightSlotCollapsed = useSlotConfigStore((state) => state.currentConfig.right.collapsed);

  useEffect(() => {
    if (!isVisible) return;

    const timer = setTimeout(() => {
      activateTerminal(sessionId);
    }, 300);

    return () => clearTimeout(timer);
  }, [sessionId, leftSlotCollapsed, rightSlotCollapsed, isVisible, activateTerminal]);

  const performTerminalSearch = useCallback((
    query: string,
    options: TerminalSearchOptions,
    direction: "next" | "previous" = "next"
  ) => {
    const instance = terminalMap.current.get(sessionId);
    if (!instance) return;

    if (!query) {
      instance.searchAddon.clearDecorations();
      instance.terminal.clearSelection();
      setTerminalSearchResults({ resultIndex: -1, resultCount: 0 });
      setTerminalSearchInvalidRegex(false);
      return;
    }

    const searchOptions: ISearchOptions = {
      caseSensitive: options.caseSensitive,
      wholeWord: options.wholeWord,
      regex: options.regex,
      incremental: direction === "next",
      decorations: TERMINAL_SEARCH_DECORATIONS,
    };

    try {
      setTerminalSearchInvalidRegex(false);
      if (direction === "previous") {
        instance.searchAddon.findPrevious(query, searchOptions);
      } else {
        instance.searchAddon.findNext(query, searchOptions);
      }
    } catch (error) {
      instance.searchAddon.clearDecorations();
      instance.terminal.clearSelection();
      setTerminalSearchResults({ resultIndex: -1, resultCount: 0 });
      setTerminalSearchInvalidRegex(options.regex);
      logger.debug("FE/terminal-view/search", "Terminal search pattern is invalid", { error });
    }
  }, [sessionId]);

  const openTerminalSearch = useCallback(() => {
    const instance = terminalMap.current.get(sessionId);
    if (!instance) return;

    instance.searchActive = true;
    setTerminalSearchOpen(true);
    setTerminalSearchFocusRequest((request) => request + 1);
    window.dispatchEvent(new CustomEvent(`autocomplete-suggest-${sessionId}`, {
      detail: { active: false, buffer: "", x: 0, y: 0 },
    }));

    if (terminalSearchQuery) {
      performTerminalSearch(terminalSearchQuery, terminalSearchOptions);
    }
  }, [performTerminalSearch, sessionId, terminalSearchOptions, terminalSearchQuery]);

  const closeTerminalSearch = useCallback(() => {
    const instance = terminalMap.current.get(sessionId);
    if (instance) {
      instance.searchActive = false;
      instance.searchAddon.clearDecorations();
      instance.terminal.clearSelection();
    }

    setTerminalSearchOpen(false);
    setTerminalSearchResults({ resultIndex: -1, resultCount: 0 });
    setTerminalSearchInvalidRegex(false);
    activateTerminal(sessionId);
  }, [activateTerminal, sessionId]);

  const handleTerminalSearchQueryChange = useCallback((query: string) => {
    setTerminalSearchQuery(query);
    performTerminalSearch(query, terminalSearchOptions);
  }, [performTerminalSearch, terminalSearchOptions]);

  const handleTerminalSearchOptionsChange = useCallback((options: TerminalSearchOptions) => {
    setTerminalSearchOptions(options);
    const instance = terminalMap.current.get(sessionId);
    instance?.searchAddon.clearDecorations();
    instance?.terminal.clearSelection();
    performTerminalSearch(terminalSearchQuery, options);
  }, [performTerminalSearch, sessionId, terminalSearchQuery]);

  const findNextTerminalSearchResult = useCallback(() => {
    performTerminalSearch(terminalSearchQuery, terminalSearchOptions, "next");
  }, [performTerminalSearch, terminalSearchOptions, terminalSearchQuery]);

  const findPreviousTerminalSearchResult = useCallback(() => {
    performTerminalSearch(terminalSearchQuery, terminalSearchOptions, "previous");
  }, [performTerminalSearch, terminalSearchOptions, terminalSearchQuery]);

  useEffect(() => {
    const handleOpenSearch = () => openTerminalSearch();
    window.addEventListener(getTerminalSearchOpenEventName(sessionId), handleOpenSearch);
    return () => {
      window.removeEventListener(getTerminalSearchOpenEventName(sessionId), handleOpenSearch);
    };
  }, [openTerminalSearch, sessionId]);

  useEffect(() => {
    const handleSearchResults = (event: Event) => {
      const results = (event as CustomEvent<{ resultIndex: number; resultCount: number }>).detail;
      setTerminalSearchResults(results);
    };
    const eventName = getTerminalSearchResultsEventName(sessionId);
    window.addEventListener(eventName, handleSearchResults);
    return () => window.removeEventListener(eventName, handleSearchResults);
  }, [sessionId]);

  useEffect(() => {
    return () => {
      const instance = terminalMap.current.get(sessionId);
      if (!instance) return;

      instance.searchActive = false;
      instance.searchAddon.clearDecorations();
      instance.terminal.clearSelection();
    };
  }, [sessionId]);

  const copyTerminalSelection = async (clearSelection = false) => {
    const instance = terminalMap.current.get(sessionId);
    if (!instance?.terminal.hasSelection()) return;

    try {
      await writeText(instance.terminal.getSelection());
      if (IS_ANDROID) toast.success(t("已复制到剪贴板"));
      if (clearSelection) {
        instance.terminal.clearSelection();
      }
    } catch (error) {
      logger.error("FE/terminal-view/clipboard", "Failed to copy terminal selection", { error });
      if (IS_ANDROID) toast.error(t("复制失败"));
    }
  };

  const pasteTerminalClipboard = async () => {
    if (!activeSession?.connector || !isTerminalConnector(activeSession.connector)) return;

    try {
      const text = await readText();
      if (text) {
        const instance = terminalMap.current.get(sessionId);
        const currentConnector = instance?.connector;
        if (!instance || !currentConnector) return;

        instance.terminal.paste(
          normalizePasteTextForConnector(text, currentConnector.protocol)
        );
      }
    } catch (error) {
      logger.error("FE/terminal-view/clipboard", "Failed to paste terminal clipboard", { error });
      if (IS_ANDROID) toast.error(t("粘贴失败"));
    }
  };

  // 快捷复制/粘贴模式：有选区时复制并清除，否则粘贴。
  const handleQuickCopyPaste = async (e: React.MouseEvent) => {
    e.preventDefault();

    if (!sessionId || !activeSession?.connector || !isTerminalConnector(activeSession.connector)) return;

    const instance = terminalMap.current.get(sessionId);
    if (!instance) return;

    if (instance.terminal.hasSelection()) {
      await copyTerminalSelection(true);
    } else {
      await pasteTerminalClipboard();
    }
  };

  const handleTerminalWheel = useCallback((event: ReactWheelEvent<HTMLElement>) => {
    if (!event.ctrlKey) return;

    event.preventDefault();
    event.stopPropagation();

    const instance = terminalMap.current.get(sessionId);
    const currentSize = Number(instance?.terminal.options.fontSize) || useSettingsStore.getState().fontSize;
    const delta = event.deltaY > 0 ? -1 : 1;
    setPaneFontSizeOverrideRef.current(paneId, clampTerminalFontSize(currentSize + delta));
  }, [paneId, sessionId]);

  const currentTheme = getResolvedTerminalTheme(
    terminalColorScheme,
    customThemes,
    terminalBackgroundMode,
    terminalBackgroundColor,
    appIsDark
  );
  const terminalSurfaceBackground = hasBackgroundImage
    ? "transparent"
    : currentTheme.background;
  const terminalTimelineWidth = getTerminalTimelineWidth(effectiveFontSize);

  if (!activeSession) {
    return null;
  }

  const connectionProtocol = activeSession.type === "local"
    ? t("本地终端")
    : activeSession.type.toUpperCase();
  const localTerminalExited = activeSession.connectionStatus.disconnectCause === "local-exited";
  const connectionTarget = activeSession.type === "ssh" && activeSession.config?.sshConfig
    ? `${activeSession.config.sshConfig.host}:${activeSession.config.sshConfig.port || 22}`
    : activeSession.type === "telnet" && activeSession.config?.telnetConfig
      ? `${activeSession.config.telnetConfig.host}:${activeSession.config.telnetConfig.port || 23}`
      : activeSession.type === "serial" && activeSession.config?.serialConfig
        ? activeSession.config.serialConfig.port
        : activeSession.host || activeSession.title;

  // 渲染内容（对应基类的 renderContent 抽象方法）
  const terminalView = (
    <main
      className={cn(
        VIEW_CONTAINER_CLASSNAME,
        "bg-transparent",
        isInteractiveStartup && "is-interactive-startup"
      )}
      onClick={IS_ANDROID ? undefined : () => activateTerminal(sessionId)}
      onWheelCapture={handleTerminalWheel}
      onContextMenu={terminalRightClickBehavior === "quick-copy-paste" ? handleQuickCopyPaste : undefined}
      data-view-type="terminal"
      data-session-id={sessionId}
      data-pane-id={paneId}
    >
      <div
        aria-hidden="true"
        className="terminal-background-layer pointer-events-none absolute inset-0"
        style={{ backgroundColor: terminalSurfaceBackground }}
      />
      {terminalSearchOpen && (
        <TerminalSearchBar
          focusRequest={terminalSearchFocusRequest}
          query={terminalSearchQuery}
          resultIndex={terminalSearchResults.resultIndex}
          resultCount={terminalSearchResults.resultCount}
          invalidRegex={terminalSearchInvalidRegex}
          options={terminalSearchOptions}
          onQueryChange={handleTerminalSearchQueryChange}
          onOptionsChange={handleTerminalSearchOptionsChange}
          onPrevious={findPreviousTerminalSearchResult}
          onNext={findNextTerminalSearchResult}
          onClose={closeTerminalSearch}
        />
      )}
      {terminalAutocomplete && (
        <TerminalAutocompleteUI
          sessionId={sessionId}
          onAccept={(text) => {
             if (acAddonRef.current) {
                 acAddonRef.current.insertCompletion(text);
             }
          }}
        />
      )}
      {terminalTimelineEnabled && (
        <TerminalTimeline
          width={terminalTimelineWidth}
          railRef={setTimelineRail}
        />
      )}
      <div
        className={cn(
          "terminal-host absolute inset-0 h-full w-full overflow-hidden pt-2 pr-0",
          localTerminalExited ? "pb-14" : "pb-2",
        )}
        style={{
          paddingLeft: terminalTimelineEnabled ? terminalTimelineWidth + 8 : 8,
        }}
      >
        <div
          ref={(el) => {
            if (!el) return;
            
            // 检查是否有缓存的容器和终端实例
            const cachedContainer = containerMap.current.get(sessionId);
            const cachedInstance = terminalMap.current.get(sessionId);

            if (cachedInstance) {
              cachedInstance.visible = isVisible;
            }
            
            if (cachedContainer && cachedInstance && cachedContainer !== el) {
              // 将终端的 DOM 元素移动到新容器中
              const terminalElement = cachedContainer.querySelector('.xterm');
              if (terminalElement) {
                el.appendChild(terminalElement);
              }
              // 更新缓存的容器引用
              containerMap.current.set(sessionId, el);
              // 分屏结构变化会重建容器，尺寸监听必须跟随终端迁移到新容器。
              cachedInstance.resizeUnsubscribe();
              cachedInstance.resizeUnsubscribe = observeTerminalContainer(cachedInstance, el);
              // 同步 xterm 与远端 PTY 的行列数，避免两端宽度不一致导致长命令覆盖。
              requestAnimationFrame(() => {
                try {
                  syncTerminalDimensions(cachedInstance);
                } catch (e) {
                  logger.warn("FE/terminal-view/refit", "Terminal refit failed after container move", { e });
                }
              });
            } else {
              // 首次挂载，直接缓存容器
              containerMap.current.set(sessionId, el);
            }
          }}
          className="terminal-xterm-wrapper h-full w-full overflow-hidden"
        />
      </div>
      {IS_ANDROID && isVisible && androidTerminal && (
        <AndroidTerminalControls
          instance={androidTerminal}
          paneId={paneId}
          clampFontSize={clampTerminalFontSize}
          onCopy={() => void copyTerminalSelection(true)}
          onPaste={() => void pasteTerminalClipboard()}
          onSearch={openTerminalSearch}
        />
      )}
      <ConnectionStatusOverlay
        sessionType={activeSession.type}
        animatedSessionId={activeSession.type === "local" ? undefined : sessionId}
        status={activeSession.connectionStatus}
        protocol={connectionProtocol}
        target={connectionTarget}
        details={activeSession.type === "ssh" && activeSession.config?.sshConfig
          ? [{ label: t("用户名"), value: activeSession.config.sshConfig.username }]
          : undefined}
        onReconnect={activeSession.type !== "local" || isInteractiveStartup || localTerminalExited ? () => reconnectSession(sessionId) : undefined}
        reconnectLabel={isInteractiveStartup ? t("重新启动终端") : undefined}
      />
    </main>
  );

  const terminalLinkConfirmation = (
    <AlertDialog
      open={pendingTerminalLink !== null}
      onOpenChange={(open) => {
        if (!open) setPendingTerminalLink(null);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("是否使用默认浏览器打开此链接？")}</AlertDialogTitle>
          <AlertDialogDescription className="break-all font-mono text-xs">
            {pendingTerminalLink}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
          <AlertDialogAction onClick={confirmTerminalLinkOpen}>
            {t("确定")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  if (terminalRightClickBehavior === "quick-copy-paste") {
    return (
      <>
        {terminalView}
        {terminalLinkConfirmation}
      </>
    );
  }

  const hasTerminalSelection = terminalContextMenuOpen
    && (terminalMap.current.get(sessionId)?.terminal.hasSelection() ?? false);

  return (
    <>
      <ContextMenu onOpenChange={setTerminalContextMenuOpen}>
        <ContextMenuTrigger asChild>
          {terminalView}
        </ContextMenuTrigger>
        <ContextMenuContent
        className={cn("min-w-52 text-xs", IS_ANDROID && "max-h-[80dvh] overflow-y-auto [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:text-sm")}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          activateTerminal(sessionId);
        }}
      >
        <ContextMenuItem
          className="py-1.5 text-xs"
          disabled={!hasTerminalSelection}
          onSelect={() => { void copyTerminalSelection(); }}
        >
          {t("复制所选内容")}
          {!IS_ANDROID && <ContextMenuShortcut>Ctrl+Shift+C</ContextMenuShortcut>}
        </ContextMenuItem>
        <ContextMenuItem
          className="py-1.5 text-xs"
          onSelect={() => { void pasteTerminalClipboard(); }}
        >
          {t("粘贴剪贴板")}
          {!IS_ANDROID && <ContextMenuShortcut>Ctrl+Shift+V</ContextMenuShortcut>}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="py-1.5 text-xs"
          onSelect={() => {
            window.setTimeout(() => {
              window.dispatchEvent(new Event(getTerminalSearchOpenEventName(sessionId)));
            }, 0);
          }}
        >
          {t("查找终端内容")}
          {!IS_ANDROID && <ContextMenuShortcut>Ctrl+F</ContextMenuShortcut>}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="py-1.5 text-xs"
          onSelect={() => terminalMap.current.get(sessionId)?.terminal.selectAll()}
        >
          {t("全选终端内容")}
        </ContextMenuItem>
        <ContextMenuItem
          className="py-1.5 text-xs"
          disabled={!hasTerminalSelection}
          onSelect={() => terminalMap.current.get(sessionId)?.terminal.clearSelection()}
        >
          {t("清除选区")}
        </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {terminalLinkConfirmation}
    </>
  );
}
