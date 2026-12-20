import { useTabsStore, type TabWorkspace, type TerminalSession } from "@/store/tabs";
import { usePanesStore } from "@/store/panes";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Check, ChevronDown, GripVertical, Plus } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AndroidConnectionStatus } from "@/components/terminal/AndroidConnectionStatus";
import { useSettingsStore } from "@/store/settings";
import { getAllLeaves } from "@/lib/pane-utils";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useCallback,
  type KeyboardEvent,
  type MouseEvent,
  type WheelEvent,
} from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  DragOverlay,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import type { ShellInfo } from "@/types/shell";
import { getAvailableShells, isWslShell } from "@/services/shellService";
import {
  TAB_DRAG_CANCEL_EVENT,
  TAB_DRAG_MOVE_EVENT,
  type TabDragCancelReason,
  cancelTabDrag,
  endTabDrag,
  startTabDrag,
  tabDragState,
  updateTabDragPosition,
} from "@/lib/tab-drag-state";
import { createPortal, flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";
import { WorkspaceTemplateDialog } from "@/components/modules/WorkspaceTemplateDialog";
import { SshBackgroundModeDialog, SshEndTmuxSessionDialog, SshActiveTmuxTagsDialog } from "@/components/layout/SshBackgroundModeControl";
import { IS_ANDROID, IS_MOBILE } from "@/lib/platform";
import { emitQuickConnect } from "@/lib/quick-connect-event";
import { useSftpPanelStore, type SftpPanelMode } from "@/store/sftp-panel";
import { SortableTab } from "./SortableTab";

interface CloseConfirmationState {
  open: boolean;
  title: string;
  description: string;
}

interface RenameState {
  open: boolean;
  sessionId: string | null;
  value: string;
}

interface TabBarProps {
  onTabActivate?: () => void;
}



function isDefaultConnectionTab(
  tabTitle: string,
  defaultShell: string,
) {
  // 简化的默认标签页判断，如果名字包含 shell 名称则认为是默认的（后续可优化）
  const normalizedTitle = tabTitle.trim().toLowerCase();
  const normalizedShell = defaultShell.trim().toLowerCase();
  return normalizedTitle.includes(normalizedShell) || normalizedTitle === "terminal" || normalizedTitle === "终端";
}

function getSessionTabTitle(session: TerminalSession | undefined, fallback: string): string {
  if (session?.type === "ssh" && (session.sshTmuxPersistenceActive || session.sshTmuxPersistenceEnabled)) {
    return session.sshTmuxSessionName || fallback;
  }
  return fallback;
}

function containsPointer(element: Element | null, x: number, y: number) {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  return x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom;
}

function canScrollDuringDrag(element: Element) {
  return tabDragState.input !== "pointer"
    || containsPointer(element, tabDragState.pointerX, tabDragState.pointerY);
}

const TAB_PREVIEW_DELAY = 400;

// 使用标签在滚动容器里的布局位置，避免浮层遮挡悬停目标。
function getHoveredTabId(container: HTMLElement, x: number) {
  const localX = x - container.getBoundingClientRect().left + container.scrollLeft;
  for (const tab of container.querySelectorAll<HTMLElement>("[data-tab-id]")) {
    if (localX >= tab.offsetLeft && localX < tab.offsetLeft + tab.offsetWidth) {
      return tab.dataset.tabId;
    }
  }
}

export function TabBar({ onTabActivate }: TabBarProps = {}) {
  const { locale, t } = useI18n();
  const tabs = useTabsStore((state) => state.tabs);
  const sessions = useTabsStore((state) => state.sessions);
  const activeTabId = useTabsStore((state) => state.activeTabId);
  const setActiveTabId = useTabsStore((state) => state.setActiveTabId);
  const addTab = useTabsStore((state) => state.addTab);
  const removeTab = useTabsStore((state) => state.removeTab);
  const reorderTabs = useTabsStore((state) => state.reorderTabs);
  const updateTab = useTabsStore((state) => state.updateTab);
  const addSession = useTabsStore((state) => state.addSession);
  const removeSession = useTabsStore((state) => state.removeSession);
  const workspaces = usePanesStore((state) => state.workspaces);
  const cleanupWorkspace = usePanesStore((state) => state.cleanupWorkspace);
  const defaultShell = useSettingsStore((state) => state.defaultShell);
  const confirmCloseNonDefaultTabs = useSettingsStore((state) => state.confirmCloseNonDefaultTabs);
  const [shells, setShells] = useState<ShellInfo[]>([]);
  const [closeConfirmation, setCloseConfirmation] = useState<CloseConfirmationState>({
    open: false,
    title: "",
    description: "",
  });
  const [renameState, setRenameState] = useState<RenameState>({
    open: false,
    sessionId: null,
    value: "",
  });
  const [workspaceTemplateDialogOpen, setWorkspaceTemplateDialogOpen] = useState(false);
  const [templateWorkspaceId, setTemplateWorkspaceId] = useState<string | null>(null);
  const [sshBackgroundSessionId, setSshBackgroundSessionId] = useState<string | null>(null);
  const [sshEndTmuxSessionId, setSshEndTmuxSessionId] = useState<string | null>(null);
  const [sshTmuxTagsSessionId, setSshTmuxTagsSessionId] = useState<string | null>(null);
  const openSftpPanel = useSftpPanelStore((state) => state.openPanel);

  const [drag, setDrag] = useState<{
    id: string;
    pointer: boolean;
    initialTabId: string | null;
  } | null>(null);
  const pendingSort = useRef<{ source: string; positions: Map<HTMLElement, number> } | null>(null);
  const [isTabsOverflowing, setIsTabsOverflowing] = useState(false);
  const pendingCloseActionRef = useRef<(() => void) | null>(null);
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const pinnedTabsContainerRef = useRef<HTMLDivElement | null>(null);
  const tabsContainerRef = useRef<HTMLDivElement | null>(null);
  const previewTimer = useRef<number | null>(null);
  const capturedPointer = useRef<{ container: HTMLElement; pointerId: number } | null>(null);
  const originalTabId = useRef<string | null>(null);
  const pinnedTabs = tabs.filter((tab) => tab.pinned);
  const unpinnedTabs = tabs.filter((tab) => !tab.pinned);
  const isActiveTabPinned = pinnedTabs.some((tab) => tab.id === activeTabId);

  const getDragContainer = useCallback((id: string) => {
    const pinned = useTabsStore.getState().tabs.find((tab) => tab.id === id)?.pinned;
    return pinned ? pinnedTabsContainerRef.current : tabsContainerRef.current;
  }, []);

  const tabCollisionDetection = useCallback<CollisionDetection>((args) => {
    const container = getDragContainer(String(args.active.id));
    const pointer = args.pointerCoordinates;
    // closestCenter 在标签栏外也会命中最近的标签，导致分屏预览期间标签持续换位。
    if (!container || (pointer && !containsPointer(container, pointer.x, pointer.y))) return [];
    const group = {
      ...args,
      droppableContainers: args.droppableContainers.filter(({ node }) => container.contains(node.current)),
    };
    // 让插入线与悬停预览指向同一标签，空白区域与键盘排序沿用最近标签。
    const hits = pointer ? pointerWithin(group) : [];
    return hits.length ? hits : closestCenter(group);
  }, [getDragContainer]);

  // 仅在松手提交排序后播放一次位移动画，拖动期间标签的位置保持不变。
  useLayoutEffect(() => {
    const sort = pendingSort.current;
    if (!sort) return;
    pendingSort.current = null;
    for (const [node, left] of sort.positions) {
      const delta = left - node.offsetLeft;
      if (!delta || !node.isConnected) continue;
      const frames = node.dataset.tabId === sort.source
        ? [{ opacity: 0.35 }, { opacity: 1 }]
        : [{ transform: `translateX(${delta}px)` }, { transform: "translateX(0)" }];
      node.animate(frames, { duration: 160, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    }
  }, [tabs]);

  useEffect(() => {
    if (IS_MOBILE) return;
    getAvailableShells()
      .then(setShells)
      .catch((err) => logger.error("FE/tab-bar", "Failed to get shells", {err}));
  }, [defaultShell]);

  useEffect(() => {
    if (!renameState.open) {
      return;
    }

    const input = renameInputRef.current;
    if (!input) {
      return;
    }

    const timer = window.setTimeout(() => {
      input.focus();
      input.select();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [renameState.open]);

  useEffect(() => {
    const updateTabsOverflow = () => {
      const container = tabsContainerRef.current;
      if (!container) {
        return;
      }

      const nextOverflow = container.scrollWidth > container.clientWidth + 1;
      setIsTabsOverflowing((current) => (current === nextOverflow ? current : nextOverflow));
    };

    const frame = window.requestAnimationFrame(updateTabsOverflow);
    const container = tabsContainerRef.current;

    if (!container || typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(frame);
    }

    const observer = new ResizeObserver(() => {
      updateTabsOverflow();
    });

    observer.observe(container);

    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [tabs, isTabsOverflowing]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (!activeTabId || tabDragState.isDragging) return;
      const container = isActiveTabPinned ? pinnedTabsContainerRef.current : tabsContainerRef.current;
      const activeTab = container?.querySelector<HTMLElement>('[aria-current="page"]');
      if (!container || !activeTab) return;

      // 只滚动标签栏，保留终端焦点和其他容器的滚动位置。
      const containerRect = container.getBoundingClientRect();
      const tabRect = activeTab.getBoundingClientRect();
      const visibleLeft = containerRect.left + container.clientLeft;
      const visibleRight = visibleLeft + container.clientWidth;
      if (tabRect.left < visibleLeft) {
        container.scrollLeft += tabRect.left - visibleLeft;
      } else if (tabRect.right > visibleRight) {
        container.scrollLeft += Math.min(tabRect.right - visibleRight, tabRect.left - visibleLeft);
      }
    });

    return () => window.cancelAnimationFrame(frame);
  }, [activeTabId, isActiveTabPinned, isTabsOverflowing]);

  const clearPreviewTimer = useCallback(() => {
    if (previewTimer.current !== null) {
      window.clearTimeout(previewTimer.current);
      previewTimer.current = null;
    }
  }, []);

  const finishPreview = useCallback(() => {
    clearPreviewTimer();
    const capture = capturedPointer.current;
    capturedPointer.current = null;
    if (capture?.container.hasPointerCapture(capture.pointerId)) {
      capture.container.releasePointerCapture(capture.pointerId);
    }
    const original = originalTabId.current;
    originalTabId.current = null;
    const state = useTabsStore.getState();
    if (original && original !== state.activeTabId && state.tabs.some((tab) => tab.id === original)) {
      state.setActiveTabId(original);
    }
  }, [clearPreviewTimer]);

  useEffect(() => {
    let pointerUpFallbackTimer: number | null = null;

    const handleTabDragMove = () => {
      const { input, sessionId: sourceId, pointerX: x, pointerY: y } = tabDragState;
      if (input !== "pointer" || !sourceId) return;
      clearPreviewTimer();

      const strip = [pinnedTabsContainerRef.current, tabsContainerRef.current]
        .find((container) => containsPointer(container, x, y));
      if (strip) {
        // 经过标签时保持正常排序，停稳后才切换分屏目标。
        const scrollLeft = strip.scrollLeft;
        previewTimer.current = window.setTimeout(() => {
          previewTimer.current = null;
          if (tabDragState.sessionId !== sourceId || !containsPointer(strip, x, y)) return;
          if (strip.scrollLeft !== scrollLeft) {
            handleTabDragMove();
            return;
          }
          const target = getHoveredTabId(strip, x);
          const state = useTabsStore.getState();
          if (!target || target === sourceId || target === state.activeTabId) return;
          if (usePanesStore.getState().workspaces[target]?.rootNode) state.setActiveTabId(target);
        }, TAB_PREVIEW_DELAY);
        return;
      }

      // 直接拖出当前标签时，进入终端区再选相邻工作区，避免横向排序切换会话。
      const state = useTabsStore.getState();
      if (state.activeTabId !== sourceId) return;
      const workspace = document.querySelector('[data-workspace-visible="true"]');
      if (!containsPointer(workspace, x, y)) return;
      const index = state.tabs.findIndex((tab) => tab.id === sourceId);
      const adjacent = state.tabs[index - 1] ?? state.tabs[index + 1];
      if (adjacent) {
        // 快速松手时也要让目标 PaneView 及时接收本次拖放。
        flushSync(() => state.setActiveTabId(adjacent.id));
      }
    };

    const handleTabDragCancelled = (event: Event) => {
      finishPreview();
      setDrag(null);
      const detail = (event as CustomEvent<{
        input?: "pointer" | "keyboard";
        reason?: TabDragCancelReason;
      }>).detail;
      const shouldCancelPointerSensor = detail?.input === "pointer"
        && (detail.reason === "pointer-lost"
          || detail.reason === "pointerup-fallback"
          || detail.reason === "window-blur");
      if (shouldCancelPointerSensor) {
        // 自定义兜底先发现异常时，同时终止 dnd-kit 内部的 PointerSensor。
        document.dispatchEvent(new Event("pointercancel", {
          bubbles: true,
          cancelable: true,
        }));
      }
    };

    const handlePointerUp = (event: PointerEvent) => {
      if (!tabDragState.isDragging || tabDragState.input !== "pointer") {
        return;
      }

      updateTabDragPosition(event.clientX, event.clientY);
      if (pointerUpFallbackTimer !== null) {
        window.clearTimeout(pointerUpFallbackTimer);
      }
      // 正常情况下 onDragEnd 会在本轮事件中先清理状态；计时器只处理漏收结束事件。
      pointerUpFallbackTimer = window.setTimeout(() => {
        pointerUpFallbackTimer = null;
        if (tabDragState.isDragging) {
          cancelTabDrag("pointerup-fallback");
        }
      }, 0);
    };

    const handleWindowBlur = () => {
      if (tabDragState.isDragging) {
        cancelTabDrag("window-blur");
      }
    };

    window.addEventListener(TAB_DRAG_MOVE_EVENT, handleTabDragMove);
    window.addEventListener(TAB_DRAG_CANCEL_EVENT, handleTabDragCancelled);
    window.addEventListener("pointerup", handlePointerUp, true);
    window.addEventListener("blur", handleWindowBlur);

    return () => {
      window.removeEventListener(TAB_DRAG_MOVE_EVENT, handleTabDragMove);
      window.removeEventListener(TAB_DRAG_CANCEL_EVENT, handleTabDragCancelled);
      window.removeEventListener("pointerup", handlePointerUp, true);
      window.removeEventListener("blur", handleWindowBlur);
      if (pointerUpFallbackTimer !== null) {
        window.clearTimeout(pointerUpFallbackTimer);
      }
      cancelTabDrag("unmount");
      finishPreview();
    };
  }, [clearPreviewTimer, finishPreview]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const draggedId = String(event.active.id);
    const activator = event.activatorEvent;
    const pointer = activator instanceof window.PointerEvent ? activator : null;
    startTabDrag(draggedId, pointer ? { x: pointer.clientX, y: pointer.clientY } : undefined);
    // 原生 Windows 远程桌面在 WebView 上方。由稳定的标签栏容器接收跨窗移动和松手。
    const container = getDragContainer(draggedId);
    if (pointer && container) {
      container.setPointerCapture(pointer.pointerId);
      capturedPointer.current = { container, pointerId: pointer.pointerId };
    }
    originalTabId.current = useTabsStore.getState().activeTabId;
    setDrag({ id: draggedId, pointer: Boolean(pointer), initialTabId: originalTabId.current });
  }, [getDragContainer]);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    // 最后一次移动与松手可能不在同一区域，按松手坐标决定是否提交排序。
    const container = getDragContainer(String(active.id));
    const pointer = tabDragState.input === "pointer";
    const shouldReorder = tabDragState.isDragging && (!pointer
      || containsPointer(container, tabDragState.pointerX, tabDragState.pointerY));
    endTabDrag(!shouldReorder);
    // 分屏成功会同步移除源标签，此时保留目标工作区。其余情况只提交排序或撤销预览。
    if (!useTabsStore.getState().tabs.some((tab) => tab.id === active.id)) {
      originalTabId.current = null;
    }
    finishPreview();
    setDrag(null);

    if (shouldReorder && over && active.id !== over.id) {
      const currentOrder = useTabsStore.getState().tabs.map((tab) => tab.id);
      const oldIndex = currentOrder.indexOf(String(active.id));
      const newIndex = currentOrder.indexOf(String(over.id));
      if (oldIndex !== -1 && newIndex !== -1) {
        if (pointer && container && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const nodes = container.querySelectorAll<HTMLElement>("[data-tab-id]");
          pendingSort.current = {
            source: String(active.id),
            positions: new Map(Array.from(nodes, (node) => [node, node.offsetLeft])),
          };
        }
        reorderTabs(arrayMove(currentOrder, oldIndex, newIndex));
      }
    }
  }, [getDragContainer, reorderTabs, finishPreview]);

  const handleDragCancel = useCallback(() => {
    cancelTabDrag("dnd");
    setDrag(null);
  }, []);

  const handleAddTab = () => {
    if (IS_MOBILE) {
      emitQuickConnect("ssh");
      return;
    }

    const shellInfo = shells.find(
      (shell) => shell.path === defaultShell || shell.name.toLowerCase() === defaultShell.toLowerCase()
    );
    const title = shellInfo
      ? shellInfo.name
      : defaultShell.includes("powershell")
        ? "PowerShell"
          : defaultShell.includes("cmd")
            ? "CMD"
            : defaultShell.includes("wsl")
              ? "WSL"
            : t("终端");

    logger.debug("FE/TabBar", "Creating new workspace and session", { title });

    // 1. 创建工作区 Tab
    const tabId = addTab({ title });
    setActiveTabId(tabId);

    // 2. 创建主会话
    const localCwd = typeof process !== "undefined" ? process.cwd() : "/";
    const sessionId = addSession({
      title,
      type: "local",
      cwd: isWslShell(defaultShell) ? undefined : localCwd,
      config: {
        shell: defaultShell,
      },
    });

    // 3. 将会话放入刚才选中的工作区
    usePanesStore.getState().addPane(sessionId);
  };

  const handleTabSwitch = (id: string) => {
    onTabActivate?.();
    setActiveTabId(id);

    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("lazy-term-focus"));
    });
  };

  const requestCloseConfirmation = (targetIds: string[], onConfirm: () => void) => {
    if (targetIds.length === 0) {
      return;
    }

    const targetIdSet = new Set(targetIds);
    const targetTabs = tabs.filter((tab) => targetIdSet.has(tab.id));
    const nonDefaultTabs = targetTabs.filter(
      (tab) => !isDefaultConnectionTab(tab.title, defaultShell)
    );

    if (!confirmCloseNonDefaultTabs || nonDefaultTabs.length === 0) {
      onConfirm();
      return;
    }

    const targetCount = nonDefaultTabs.length;
    const previewNames = nonDefaultTabs.slice(0, 3).map((tab) =>
      locale === "zh-CN" ? `“${tab.title}”` : `"${tab.title}"`,
    );
    const remainingCount = targetCount - previewNames.length;
    const sessionSummary = remainingCount > 0
      ? `${previewNames.join(locale === "zh-CN" ? "、" : ", ")} ${t("等 {count} 个工作区", { count: targetCount })}`
      : previewNames.join(locale === "zh-CN" ? "、" : ", ");

    pendingCloseActionRef.current = onConfirm;
    setCloseConfirmation({
      open: true,
      title: targetCount === 1
        ? t("确认关闭 {name}？", { name: previewNames[0] })
        : t("确认关闭 {count} 个非默认工作区？", { count: targetCount }),
      description: t("将关闭 {summary}，相关连接会立即断开。", { summary: sessionSummary }),
    });
  };

  const handleCloseDialogChange = (open: boolean) => {
    if (open) {
      setCloseConfirmation((state) => ({ ...state, open: true }));
      return;
    }

    pendingCloseActionRef.current = null;
    setCloseConfirmation((state) => ({ ...state, open: false }));
  };

  const handleConfirmClose = () => {
    const pendingAction = pendingCloseActionRef.current;
    pendingCloseActionRef.current = null;
    setCloseConfirmation((state) => ({ ...state, open: false }));
    pendingAction?.();
  };

  const _closeWorkspace = (tabId: string) => {
    // 找出所有关联的 session，关闭它们
    const leaves = usePanesStore.getState().getAllLeaves(tabId);
    leaves.forEach(l => {
      if (l.sessionId) removeSession(l.sessionId);
    });
    // 清理并在 TabBar 中移除
    cleanupWorkspace(tabId);
    removeTab(tabId);
  }

  const handleCloseTab = (event: MouseEvent<HTMLButtonElement>, id: string) => {
    event.stopPropagation();
    requestCloseConfirmation([id], () => _closeWorkspace(id));
  };

  const handleCloseOthers = (id: string) => {
    const targetIds = tabs.filter((tab) => tab.id !== id).map((tab) => tab.id);
    requestCloseConfirmation(
      targetIds,
      () => {
        targetIds.forEach(_closeWorkspace);
      }
    );
  };

  const handleCloseLeft = (id: string) => {
    const targetIndex = tabs.findIndex((tab) => tab.id === id);
    if (targetIndex <= 0) {
      return;
    }

    const targetIds = tabs.slice(0, targetIndex).map((tab) => tab.id);
    requestCloseConfirmation(
      targetIds,
      () => {
        targetIds.forEach(_closeWorkspace);
      }
    );
  };

  const handleCloseRight = (id: string) => {
    const targetIndex = tabs.findIndex((tab) => tab.id === id);
    if (targetIndex === -1 || targetIndex >= tabs.length - 1) {
      return;
    }

    const targetIds = tabs.slice(targetIndex + 1).map((tab) => tab.id);
    requestCloseConfirmation(
      targetIds,
      () => {
        targetIds.forEach(_closeWorkspace);
      }
    );
  };

  const cloneSessionConfig = <T,>(value: T): T => {
    if (value === undefined || value === null) {
      return value;
    }

    if (typeof structuredClone === "function") {
      return structuredClone(value);
    }

    return JSON.parse(JSON.stringify(value)) as T;
  };

  const handleDuplicateSession = (id: string) => {
    const sourceTab = tabs.find((tab) => tab.id === id);
    const leaves = usePanesStore.getState().getAllLeaves(id);

    if (!sourceTab || leaves.length !== 1 || !leaves[0]?.sessionId) {
      return;
    }

    const sourceSession = useTabsStore.getState().sessions.find((session) => session.id === leaves[0].sessionId);
    if (!sourceSession) {
      return;
    }

    const tabId = addTab({ title: sourceTab.title });
    setActiveTabId(tabId);

    const sessionId = addSession({
      title: sourceSession.title,
      type: sourceSession.type,
      cwd: sourceSession.cwd,
      host: sourceSession.host,
      config: cloneSessionConfig(sourceSession.config),
    });

    usePanesStore.getState().addPane(sessionId);
  };

  const handleRenameOpen = (id: string) => {
    const session = tabs.find((tab) => tab.id === id);
    if (!session) {
      return;
    }

    setRenameState({
      open: true,
      sessionId: id,
      value: session.title,
    });
  };

  const handleRenameDialogChange = (open: boolean) => {
    setRenameState((state) => open
      ? { ...state, open: true }
      : { open: false, sessionId: null, value: "" }
    );
  };

  const handleSshBackgroundDialogChange = useCallback((open: boolean) => {
    if (!open) {
      setSshBackgroundSessionId(null);
    }
  }, []);

  const handleSshEndTmuxDialogChange = useCallback((open: boolean) => {
    if (!open) {
      setSshEndTmuxSessionId(null);
    }
  }, []);

  const openSftpPanelForSession = useCallback((mode: SftpPanelMode, sessionId: string) => {
    const session = useTabsStore.getState().sessions.find((candidate) => candidate.id === sessionId);
    const sshConfig = session?.type === "ssh" ? session.config?.sshConfig : undefined;
    if (!session || !sshConfig) {
      return;
    }

    openSftpPanel({
      mode,
      sshSessionId: session.connector?.getBackendSessionId?.(),
      targetNode: {
        id: session.id,
        type: "ssh",
        name: session.title,
        parentId: null,
        config: sshConfig,
        order: 0,
      },
    });
  }, [openSftpPanel]);

  const handleRenameSubmit = () => {
    const nextTitle = renameState.value.trim();
    if (!renameState.sessionId || !nextTitle) {
      return;
    }

    updateTab(renameState.sessionId, { title: nextTitle });
    setRenameState({ open: false, sessionId: null, value: "" });
  };

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleRenameSubmit();
    }
  };

  const handleOpenWorkspaceTemplates = (tabId: string | null = activeTabId) => {
    if (tabId) {
      setActiveTabId(tabId);
    }
    setTemplateWorkspaceId(tabId);
    setWorkspaceTemplateDialogOpen(true);
  };




  const handleTabsWheel = (event: WheelEvent<HTMLDivElement>) => {
    const container = event.currentTarget;
    if (container.scrollWidth <= container.clientWidth) {
      return;
    }

    const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY)
      ? event.deltaX
      : event.deltaY;

    if (delta === 0) {
      return;
    }

    container.scrollLeft += delta;
    event.preventDefault();
  };

  const addTabButton = (
    <Button
      variant="ghost"
      size="icon"
      className={cn("tabbar-add-button h-11! w-11! rounded-none! hover:bg-transparent!", IS_MOBILE && "[&_svg]:size-5!")}
      onClick={handleAddTab}
      aria-label={t("新增标签页")}
    >
      <Plus />
    </Button>
  );

  const tabDetails = new Map(tabs.map((tab) => {
    const rootNode = workspaces[tab.id]?.rootNode;
    const leaves = rootNode ? getAllLeaves(rootNode) : [];
    const leafSessions = leaves.map((leaf) => sessions.find((session) => session.id === leaf.sessionId));
    const title = leaves.length > 1
      ? leafSessions.map((session) => session?.title || t("新标签")).join(" | ")
      : tab.title;
    const displayTitle = leaves.length > 1
      ? leafSessions.map((session) => getSessionTabTitle(session, session?.title || t("新标签"))).join(" | ")
      : getSessionTabTitle(leafSessions[0], tab.title);
    const tabSessions = leafSessions.filter((session): session is TerminalSession => Boolean(session));
    const connectionPhase = tabSessions.find((session) => session.connectionStatus.phase === "failed")?.connectionStatus.phase
      ?? tabSessions.find((session) => session.connectionStatus.phase === "disconnected")?.connectionStatus.phase
      ?? tabSessions.find((session) => ["connecting", "authenticating", "reconnecting"].includes(session.connectionStatus.phase))?.connectionStatus.phase
      ?? tabSessions[0]?.connectionStatus.phase;
    return [tab.id, { title, displayTitle, leaves, tabSessions, connectionPhase }];
  }));

  const renderTab = (tab: TabWorkspace) => {
    const { title, displayTitle, leaves, tabSessions, connectionPhase } = tabDetails.get(tab.id)!;
    const isSplit = leaves.length > 1;
    const canDuplicate = leaves.length === 1 && !!leaves[0]?.sessionId;
    const singleSession = canDuplicate ? tabSessions[0] : undefined;
    const backgroundModeEnabled = tabSessions.some((session) =>
      session.type === "ssh" && session.sshBackgroundModeEnabled === true
    );
    const tmuxPersistenceEnabled = tabSessions.some((session) =>
      session.type === "ssh" && session.sshTmuxPersistenceEnabled === true
    );
    const tmuxPersistenceActive = tabSessions.some((session) =>
      session.type === "ssh" && session.sshTmuxPersistenceActive === true
    );
    const tmuxSessionName = tabSessions.find((session) =>
      session.type === "ssh"
      && (session.sshTmuxPersistenceActive === true || session.sshTmuxPersistenceEnabled === true)
    )?.sshTmuxSessionName;

    return (
      <SortableTab
        key={tab.id}
        id={tab.id}
        title={title}
        displayTitle={displayTitle}
        isSplit={isSplit}
        active={activeTabId === tab.id}
        pointerDrag={drag?.pointer ? drag : null}
        pinned={tab.pinned}
        canCloseLeft={tabs[0]?.id !== tab.id}
        canCloseRight={tabs[tabs.length - 1]?.id !== tab.id}
        canDuplicate={canDuplicate}
        sessionType={singleSession?.type}
        sessionId={singleSession?.id}
        backgroundModeEnabled={backgroundModeEnabled}
        tmuxPersistenceEnabled={tmuxPersistenceEnabled}
        tmuxPersistenceActive={tmuxPersistenceActive}
        tmuxSessionName={tmuxSessionName}
        tabSessions={tabSessions}
        connectionPhase={connectionPhase}
        onSwitch={handleTabSwitch}
        onClose={handleCloseTab}
        onDuplicate={handleDuplicateSession}
        onSaveAsTemplate={handleOpenWorkspaceTemplates}
        onRename={handleRenameOpen}
        onCloseOthers={handleCloseOthers}
        onCloseLeft={handleCloseLeft}
        onCloseRight={handleCloseRight}
        onSftpUpload={(sessionId) => openSftpPanelForSession("upload", sessionId)}
        onSftpDownload={(sessionId) => openSftpPanelForSession("download", sessionId)}
        onRequestSshBackgroundEnable={setSshBackgroundSessionId}
        onRequestSshEndTmux={setSshEndTmuxSessionId}
        onRequestSshTmuxTags={setSshTmuxTagsSessionId}
      />
    );
  };

  return (
    <div className="tabbar-surface">
      <div className="flex min-w-0 flex-1 overflow-hidden">
        <DndContext
          sensors={sensors}
          autoScroll={{ canScroll: canScrollDuringDrag }}
          collisionDetection={tabCollisionDetection}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={handleDragCancel}
        >
          {pinnedTabs.length > 0 && (
            <SortableContext items={pinnedTabs.map((tab) => tab.id)} strategy={horizontalListSortingStrategy}>
              <div
                ref={pinnedTabsContainerRef}
                className={cn("tabbar-scroll relative no-scrollbar flex-none!", unpinnedTabs.length ? "max-w-1/2" : "max-w-[calc(100%_-_3.75rem)]")}
                onWheel={handleTabsWheel}
              >
                {pinnedTabs.map(renderTab)}
              </div>
            </SortableContext>
          )}
          <SortableContext items={unpinnedTabs.map((tab) => tab.id)} strategy={horizontalListSortingStrategy}>
            <div
              ref={tabsContainerRef}
              className="tabbar-scroll relative no-scrollbar"
              onWheel={handleTabsWheel}
            >
              {unpinnedTabs.map(renderTab)}
              {!isTabsOverflowing ? (
                <div className="tabbar-action tabbar-action-inline relative z-10 shrink-0">
                  {addTabButton}
                </div>
              ) : null}
            </div>
          </SortableContext>
          {typeof document !== "undefined" && createPortal(
            <DragOverlay zIndex={9999} dropAnimation={null} style={{ pointerEvents: "none" }}>
              {drag ? (
                <div className={cn("tab-drag-preview", drag.pointer && "translate-y-11")}>
                  <GripVertical className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="truncate">
                    {tabDetails.get(drag.id)?.displayTitle || t("标签")}
                  </span>
                </div>
              ) : null}
            </DragOverlay>,
            document.body
          )}
        </DndContext>
      </div>

      {isTabsOverflowing ? (
        <div className="tabbar-action relative z-10">
          {addTabButton}
        </div>
      ) : null}

      {IS_ANDROID && tabs.length > 1 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className="h-11 shrink-0" aria-label={t("切换会话")}>
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-[min(60dvh,var(--radix-dropdown-menu-content-available-height))] w-[min(20rem,90vw)] overflow-y-auto">
            {[...pinnedTabs, ...unpinnedTabs].map(({ id }) => {
              const { displayTitle, connectionPhase } = tabDetails.get(id)!;
              return (
                <DropdownMenuItem key={id} className="min-h-11 gap-2" onSelect={() => handleTabSwitch(id)}>
                  <Check className={cn("size-4 shrink-0", id !== activeTabId && "invisible")} />
                  <span className="min-w-0 flex-1 break-all">{displayTitle}</span>
                  {connectionPhase && <AndroidConnectionStatus phase={connectionPhase} />}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <SshBackgroundModeDialog
        sessionId={sshBackgroundSessionId}
        open={sshBackgroundSessionId !== null}
        onOpenChange={handleSshBackgroundDialogChange}
      />

      <SshEndTmuxSessionDialog
        sessionId={sshEndTmuxSessionId}
        open={sshEndTmuxSessionId !== null}
        onOpenChange={handleSshEndTmuxDialogChange}
      />

      {sshTmuxTagsSessionId && (
        <SshActiveTmuxTagsDialog
          key={sshTmuxTagsSessionId}
          sessionId={sshTmuxTagsSessionId}
          onClose={() => setSshTmuxTagsSessionId(null)}
        />
      )}

      <AlertDialog open={closeConfirmation.open} onOpenChange={handleCloseDialogChange}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{closeConfirmation.title}</AlertDialogTitle>
            <AlertDialogDescription>{closeConfirmation.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmClose}>{t("确认关闭")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={renameState.open} onOpenChange={handleRenameDialogChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("重命名标签页")}</DialogTitle>
            <DialogDescription>{t("修改当前标签页显示名称。")}</DialogDescription>
          </DialogHeader>
          <Input
            ref={renameInputRef}
            value={renameState.value}
            onChange={(event) => setRenameState((state) => ({ ...state, value: event.target.value }))}
            onKeyDown={handleRenameKeyDown}
            maxLength={80}
            placeholder={t("输入标签页名称")}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => handleRenameDialogChange(false)}>
              {t("取消")}
            </Button>
            <Button onClick={handleRenameSubmit} disabled={!renameState.value.trim()}>
              {t("保存")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <WorkspaceTemplateDialog
        open={workspaceTemplateDialogOpen}
        workspaceId={templateWorkspaceId}
        onOpenChange={(open) => {
          setWorkspaceTemplateDialogOpen(open);
          if (!open) {
            setTemplateWorkspaceId(null);
          }
        }}
      />
    </div>
  );
}
