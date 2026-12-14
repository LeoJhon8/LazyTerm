import type { Terminal } from "@xterm/xterm";
import type { FitAddon } from "@xterm/addon-fit";
import type { SearchAddon } from "@xterm/addon-search";
import type { WebglAddon } from "@xterm/addon-webgl";
import type { AutocompleteTerminalAddon } from "./AutocompleteTerminalAddon";
import type { CommandTimelineController } from "./CommandTimelineController";
import type { LongCommandTracker } from "./LongCommandTracker";
import type { ITerminalConnector } from "@/types/terminal";
import { logger } from "@/lib/logger";
import { IS_MOBILE } from "@/lib/platform";
import { useTabsStore } from "@/store/tabs";
import {
  windowResizeCoordinator,
  type WindowResizeSnapshot,
} from "@/services/windowResizeCoordinator";

// 全局 Terminal 实例缓存，确保切换 tab 时输出历史不丢失
export const globalTerminalCache = new Map<string, TerminalInstance>();
export const globalContainerCache = new Map<string, HTMLDivElement>();
const MAX_TERMINAL_OUTPUT_BATCH = 256 * 1024;
const TERMINAL_REMOTE_RESIZE_INTERVAL_MS = 96;
export class OrderedTerminalOutput {
  private pending: string[] = [];
  private writing = false;
  private disposed = false;
  private readonly terminal: Terminal;

  constructor(terminal: Terminal) {
    this.terminal = terminal;
  }

  write(data: string) {
    if (this.disposed || !data) return;
    this.pending.push(data);
    this.drain();
  }

  dispose() {
    this.disposed = true;
    this.pending = [];
  }

  private takeBatch() {
    let batch = "";
    while (this.pending.length > 0 && batch.length < MAX_TERMINAL_OUTPUT_BATCH) {
      const next = this.pending[0];
      const remaining = MAX_TERMINAL_OUTPUT_BATCH - batch.length;
      if (next.length <= remaining) {
        batch += next;
        this.pending.shift();
      } else {
        batch += next.slice(0, remaining);
        this.pending[0] = next.slice(remaining);
      }
    }
    return batch;
  }

  private drain() {
    if (this.disposed || this.writing || this.pending.length === 0) return;

    const batch = this.takeBatch();
    this.writing = true;
    this.terminal.write(batch, () => {
      this.writing = false;
      this.drain();
    });
  }
}

export interface TerminalInstance {
  terminal: Terminal;
  output: OrderedTerminalOutput;
  fitAddon: FitAddon;
  searchAddon: SearchAddon;
  searchResultsDisposable: { dispose(): void };
  searchActive: boolean;
  onTouchSelection?: (phase: "start" | "release" | "copy") => void;
  resizeUnsubscribe: () => void;
  timeline: CommandTimelineController;
  longCommandTracker: LongCommandTracker;
  connector?: ITerminalConnector;
  writeInput: (connector: ITerminalConnector, data: string) => void;
  inputDisposable?: { dispose(): void };
  parserDisposables?: Array<{ dispose(): void }>;
  dataUnsubscribe?: () => void;
  dispose: () => void;
  webglAddon?: WebglAddon | null;
  acAddon?: AutocompleteTerminalAddon | null;
  visible: boolean;
  termState: {
    isTransitioning: boolean;
    timeoutId?: number;
    lastSentConnector?: ITerminalConnector;
    lastSentCols?: number;
    lastSentRows?: number;
    lastRemoteResizeAt?: number;
  };
}

export function refreshTerminalViewport(terminal: Terminal) {
  if (terminal.rows > 0) {
    terminal.refresh(0, terminal.rows - 1);
  }
}

export function syncTerminalDimensions(
  instance: TerminalInstance,
  options: {
    notifyRemote?: boolean;
    refreshViewport?: boolean;
    throttleRemote?: boolean;
  } = {},
) {
  if (!instance.visible) return;

  const {
    notifyRemote = true,
    refreshViewport = true,
    throttleRemote = false,
  } = options;
  const { terminal, fitAddon, connector, termState } = instance;
  const dims = fitAddon.proposeDimensions();
  if (!dims || dims.cols <= 0 || dims.rows <= 0) return;

  if (dims.cols !== terminal.cols || dims.rows !== terminal.rows) {
    fitAddon.fit();
  }

  if (refreshViewport) {
    refreshTerminalViewport(terminal);
  }

  if (!notifyRemote || !connector?.isConnected) return;

  const now = performance.now();
  if (
    throttleRemote
    && termState.lastRemoteResizeAt !== undefined
    && now - termState.lastRemoteResizeAt < TERMINAL_REMOTE_RESIZE_INTERVAL_MS
  ) {
    return;
  }

  if (!instance.visible || instance.connector !== connector || !connector.isConnected) {
    return;
  }

  const cols = terminal.cols;
  const rows = terminal.rows;
  if (
    termState.lastSentConnector === connector
    && termState.lastSentCols === cols
    && termState.lastSentRows === rows
  ) {
    return;
  }

  termState.lastSentConnector = connector;
  termState.lastSentCols = cols;
  termState.lastSentRows = rows;
  termState.lastRemoteResizeAt = now;
  connector.resize?.(cols, rows);
}

function applyTerminalResizeSnapshot(
  instance: TerminalInstance,
  snapshot: WindowResizeSnapshot,
) {
  if (!instance.visible) return;

  if (snapshot.sources.every((source) => source === "move")) {
    return;
  }

  // Android's IME changes the native and visual viewports in separate steps.
  // Keep the current terminal grid until layout settles to avoid repeated
  // reflow, canvas refreshes and remote PTY resizes while the keyboard opens.
  if (IS_MOBILE && snapshot.phase !== "idle") return;

  const isAlternateScreen = instance.terminal.buffer.active.type === "alternate";
  if (snapshot.phase !== "idle" && isAlternateScreen) {
    refreshTerminalViewport(instance.terminal);
    return;
  }

  syncTerminalDimensions(instance, {
    notifyRemote: snapshot.phase !== "settling",
    throttleRemote: snapshot.phase === "resizing",
  });
}

export function observeTerminalContainer(
  instance: TerminalInstance,
  container: HTMLDivElement,
): () => void {
  return windowResizeCoordinator.observe(container, (snapshot) => {
    applyTerminalResizeSnapshot(instance, snapshot);
  });
}

// The last pane can unmount before React effects run. Tie cleanup to session removal,
// not view unmounts, since layout changes reparent live terminals.
export function manageTerminalCache() {
  return useTabsStore.subscribe(({ sessions }, previous) => {
    if (sessions.length >= previous.sessions.length) return;
    const current = new Set(sessions.map((session) => session.id));
    for (const { id } of previous.sessions) {
      if (current.has(id)) continue;
      const instance = globalTerminalCache.get(id);
      globalTerminalCache.delete(id);
      globalContainerCache.delete(id);
      try {
        instance?.dispose();
      } catch (error) {
        logger.warn("FE/terminal-view/dispose", "Failed to dispose terminal", { id, error });
      }
    }
  });
}
