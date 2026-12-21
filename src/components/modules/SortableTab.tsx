import { HoverTooltip } from "@/components/ui/tooltip";
import { type TerminalSession } from "@/store/tabs";
import { useTmuxTabTags } from "@/hooks/useTmuxTabTags";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  X,
  Columns,
  Pencil,
  Pin,
  PinOff,
  XCircle,
  ArrowLeftToLine,
  ArrowRightToLine,
  Copy,
  Maximize,
  LayoutTemplate,
  Radio,
  Upload,
  Download,
} from "lucide-react";
import {
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SortGrip } from "@/components/ui/SortableList";
import { getSortTransition } from "@/lib/sort-feedback";
import { ConnectionPhase, connectionPhases } from "@/components/terminal/ConnectionPhase";
import type { SessionConnectionPhase } from "@/types/terminal";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { IS_ANDROID, IS_MOBILE } from "@/lib/platform";
import { useI18n } from "@/i18n";
import { SshBackgroundModeMenuItem } from "@/components/layout/SshBackgroundModeControl";
import { SessionIcon } from "@/components/layout/SessionIcon";
import { togglePinnedTab } from "@/lib/pinned-tabs";
import { getRdpFitWindowEventName } from "@/lib/rdp-resolution";

function getTabIcon(type: TerminalSession["type"] | undefined, isSplit?: boolean) {
  if (isSplit) {
    return <Columns className="tab-session-icon selection-icon opacity-70" />;
  }

  return type ? <SessionIcon type={type} className="tab-session-icon selection-icon" /> : null;
}

export function TabLabel({ displayTitle, sessionType, isSplit, connectionPhase, pinned, backgroundModeEnabled }: {
  displayTitle: string;
  sessionType?: TerminalSession["type"];
  isSplit?: boolean;
  connectionPhase?: SessionConnectionPhase;
  pinned?: boolean;
  backgroundModeEnabled?: boolean;
}) {
  return (
    <span className="pointer-events-none min-w-0 flex-1 text-ui flex items-center gap-1.5 leading-5">
      {getTabIcon(sessionType, isSplit)}
      {connectionPhase && (
        <ConnectionPhase phase={connectionPhase} compact className={IS_ANDROID ? "size-2.5" : undefined} />
      )}
      <span className="min-w-0 flex-1 truncate">{displayTitle}</span>
      {pinned && <Pin className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden="true" />}
      {backgroundModeEnabled && (
        <Radio
          className="h-3 w-3 shrink-0 text-success"
          aria-hidden="true"
        />
      )}
    </span>
  );
}

export function SortableTab({
  id,
  title,
  displayTitle,
  active,
  pointerDrag,
  pinned,
  canCloseLeft,
  canCloseRight,
  canDuplicate,
  isSplit,
  sessionType,
  sessionId,
  backgroundModeEnabled,
  tmuxPersistenceEnabled,
  tmuxPersistenceActive,
  tmuxSessionName,
  tabSessions,
  connectionPhase,
  onSwitch,
  onClose,
  onDuplicate,
  onSaveAsTemplate,
  onRename,
  onCloseOthers,
  onCloseLeft,
  onCloseRight,
  onSftpUpload,
  onSftpDownload,
  onRequestSshBackgroundEnable,
  onRequestSshEndTmux,
  onRequestSshTmuxTags,
}: {
  id: string;
  title: string;
  displayTitle: string;
  active: boolean;
  pointerDrag: { initialTabId: string | null } | null;
  pinned?: boolean;
  canCloseLeft: boolean;
  canCloseRight: boolean;
  canDuplicate: boolean;
  sessionType?: TerminalSession["type"];
  sessionId?: string;
  backgroundModeEnabled?: boolean;
  tmuxPersistenceEnabled?: boolean;
  tmuxPersistenceActive?: boolean;
  tmuxSessionName?: string;
  tabSessions: TerminalSession[];
  connectionPhase?: SessionConnectionPhase;
  onSwitch: (id: string) => void;
  onClose: (event: MouseEvent<HTMLButtonElement>, id: string) => void;
  onDuplicate: (id: string) => void;
  onSaveAsTemplate: (id: string) => void;
  onRename: (id: string) => void;
  onCloseOthers: (id: string) => void;
  onCloseLeft: (id: string) => void;
  onCloseRight: (id: string) => void;
  onSftpUpload: (sessionId: string) => void;
  onSftpDownload: (sessionId: string) => void;
  onRequestSshBackgroundEnable: (sessionId: string) => void;
  onRequestSshEndTmux: (sessionId: string) => void;
  onRequestSshTmuxTags: (sessionId: string) => void;
  isSplit?: boolean;
}) {
  const { t } = useI18n();
  const { lines: tmuxTagLines, loadTags } = useTmuxTabTags(tabSessions);
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    isSorting,
    activeIndex,
    overIndex,
    isOver,
  } = useSortable({ id, transition: getSortTransition() });
  const pointerSorting = pointerDrag !== null;
  const isSplitTarget = pointerSorting && active && !isDragging;
  const showInsertion = pointerSorting ? isOver && !isDragging : isDragging;
  const insertionSide = showInsertion && activeIndex >= 0 && overIndex >= 0 && activeIndex !== overIndex
    ? (activeIndex < overIndex ? "right" : "left")
    : undefined;
  const [contextMenuKey, setContextMenuKey] = useState(0);
  const contextMenuTriggerRef = useRef<HTMLDivElement | null>(null);

  const handleKeyUp = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSwitch(id);
    }
  };

  const handleClosePointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
  };

  const handleContextMenuPointerDownCapture = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 2) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const { clientX, clientY, screenX, screenY } = event;
    // Recreate the Root synchronously, then open the new trigger directly at
    // this pointer. This avoids Radix batching the old close and new open into
    // one unchanged `open=true` state on repeated right clicks.
    flushSync(() => {
      setContextMenuKey((current) => current + 1);
    });
    contextMenuTriggerRef.current?.dispatchEvent(new window.MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      button: 2,
      buttons: 2,
      clientX,
      clientY,
      screenX,
      screenY,
      view: window,
    }));
  };

  const tmuxPending = backgroundModeEnabled && tmuxPersistenceEnabled && !tmuxPersistenceActive;
  const backgroundStatus = tmuxPersistenceActive
    ? t("tmux 可恢复会话已连接")
    : tmuxPending
      ? t("tmux 可恢复模式将在重连后生效")
      : backgroundModeEnabled
        ? t("后台模式已开启")
        : null;
  const tmuxSessionStatus = tmuxSessionName ? `tmux: ${tmuxSessionName}` : null;
  const tabTooltip = [title, connectionPhase && t(connectionPhases[connectionPhase].label), pinned && t("已固定"), backgroundStatus, tmuxSessionStatus, ...tmuxTagLines].filter(Boolean).join("\n");

  return (
    <div
      ref={setNodeRef}
      data-tab-id={id}
      data-sort-drop={insertionSide}
      data-split-target={isSplitTarget || undefined}
      style={{
        transform: pointerSorting ? undefined : CSS.Transform.toString(transform),
        transition: pointerSorting ? undefined : transition,
        zIndex: insertionSide ? 5 : undefined,
      }}
      className={cn("relative shrink-0", isDragging && "rounded-md bg-primary/5", pointerSorting && "pointer-events-none")}
    >
      <ContextMenu
        key={contextMenuKey}
        modal={false}
      >
        <ContextMenuTrigger asChild>
          <HoverTooltip content={tabTooltip}>
            <div
              ref={contextMenuTriggerRef}
              className={cn(
                "tab-item selection-inset group select-none",
                IS_MOBILE ? "cursor-pointer" : "cursor-default gap-5",
                // 拖动源的 aria-pressed 和分屏目标分别有自己的反馈。
                !isDragging && !isSplitTarget && "selectable-row selection-label",
                isDragging && "opacity-drag-source",
              )}
              aria-label={tabTooltip}
              aria-current={active ? "page" : undefined}
              style={pointerDrag ? {
                // 悬停切换工作区时保持原字重，避免文字宽度变化推挤相邻标签。
                fontWeight: id === pointerDrag.initialTabId
                  ? "var(--app-font-weight-bold)"
                  : "var(--tab-weight)",
              } : undefined}
              onClick={() => onSwitch(id)}
              onKeyUp={handleKeyUp}
              onPointerEnter={loadTags}
              onFocus={loadTags}
              {...attributes}
              {...listeners}
              onPointerDownCapture={handleContextMenuPointerDownCapture}
            >
              <TabLabel
                displayTitle={displayTitle}
                sessionType={sessionType}
                isSplit={isSplit}
                connectionPhase={connectionPhase}
                pinned={pinned}
                backgroundModeEnabled={backgroundModeEnabled}
              />
              {!IS_MOBILE && <SortGrip sorting={isSorting} className="right-8" />}

              {(!IS_ANDROID || active) && <Button
                variant="ghost"
                size="icon-xs"
                className={`tab-close text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-inset focus-visible:ring-offset-0 ${
                  active ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                }`}
                onPointerDown={handleClosePointerDown}
                onClick={(event) => onClose(event, id)}
                aria-label={t("关闭 {title}", { title })}
              >
                <X />
              </Button>}
            </div>
          </HoverTooltip>
        </ContextMenuTrigger>
        <ContextMenuContent className="min-w-40 text-xs">
          {sessionType === "rdp" && sessionId ? (
            <>
              <ContextMenuItem
                className="py-1 text-xs"
                disabled={connectionPhase !== "connected"}
                onSelect={() => window.dispatchEvent(new Event(getRdpFitWindowEventName(sessionId)))}
              >
                <Maximize className="mr-2 h-3.5 w-3.5" />
                {t("适应窗口大小")}
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          {!IS_ANDROID && sessionType === "ssh" && sessionId ? (
            <>
              <ContextMenuItem className="py-1 text-xs" onSelect={() => onSftpUpload(sessionId)}>
                <Upload className="mr-2 h-3.5 w-3.5" />
                {t("上传文件")}
              </ContextMenuItem>
              <ContextMenuItem className="py-1 text-xs" onSelect={() => onSftpDownload(sessionId)}>
                <Download className="mr-2 h-3.5 w-3.5" />
                {t("下载文件")}
              </ContextMenuItem>
              <ContextMenuSeparator />
            </>
          ) : null}
          {sessionId ? (
            <SshBackgroundModeMenuItem
              sessionId={sessionId}
              onRequestEnable={onRequestSshBackgroundEnable}
              onRequestEndTmux={onRequestSshEndTmux}
              onRequestEditTags={onRequestSshTmuxTags}
            />
          ) : null}
          <ContextMenuItem className="py-1 text-xs" disabled={!canDuplicate} onClick={() => onDuplicate(id)}>
            <Copy className="mr-2 h-3.5 w-3.5" />
            {t("复制会话")}
          </ContextMenuItem>
          {isSplit ? (
            <ContextMenuItem className="py-1 text-xs" onClick={() => onSaveAsTemplate(id)}>
              <LayoutTemplate className="mr-2 h-3.5 w-3.5" />
              {t("保存为工作区")}
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem className="py-1 text-xs" onClick={() => onRename(id)}>
            <Pencil className="mr-2 h-3.5 w-3.5" />
            {t("重命名标签页")}
          </ContextMenuItem>
          <ContextMenuItem className="py-1 text-xs" onSelect={() => void togglePinnedTab(id)}>
            {pinned ? <PinOff className="mr-2 h-3.5 w-3.5" /> : <Pin className="mr-2 h-3.5 w-3.5" />}
            {pinned ? t("取消固定标签页") : t("固定标签页")}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem className="py-1 text-xs" onClick={() => onCloseOthers(id)}>
            <XCircle className="mr-2 h-3.5 w-3.5" />
            {t("关闭其他")}
          </ContextMenuItem>
          <ContextMenuItem className="py-1 text-xs" disabled={!canCloseLeft} onClick={() => onCloseLeft(id)}>
            <ArrowLeftToLine className="mr-2 h-3.5 w-3.5" />
            {t("关闭左侧")}
          </ContextMenuItem>
          <ContextMenuItem className="py-1 text-xs" disabled={!canCloseRight} onClick={() => onCloseRight(id)}>
            <ArrowRightToLine className="mr-2 h-3.5 w-3.5" />
            {t("关闭右侧")}
          </ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
    </div>
  );
}
