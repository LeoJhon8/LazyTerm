import { HoverTooltip } from "@/components/ui/tooltip";
import { SortGrip } from "@/components/ui/SortableList";
import { useState, useId, useMemo, type MouseEvent } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import {
  Folder,
  Server,
  ChevronRight,
  ChevronDown,
  Plus,
  FolderPlus,
  Copy,
  Pencil,
  Trash2,
  Terminal,
  Upload,
  Download,
  AppWindow,
  ScreenShare,
  Usb,
  GripVertical,
  LayoutTemplate,
  LoaderCircle,
  Radio,
  RefreshCw,
} from "lucide-react";

import { backgroundLabel, type BackgroundProvider, type BackgroundSession } from "@/lib/ssh-background";
import { useAgentLists } from "@/store/ssh-agent-sessions";
import { cn } from "@/lib/utils";
import { IS_ANDROID, IS_MOBILE } from "@/lib/platform";
import { getSshRouteKey } from "@/services/connection/sshLogin";
import { useSshProfilesStore, type SessionNode } from "@/store/ssh-profiles";
import { useCredentialsStore } from "@/store/credentials";
import { getSshTmuxTargetKey, useSshTmuxSessionsStore } from "@/store/ssh-tmux-sessions";
import { useI18n } from "@/i18n";
import {
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger, ContextMenuSeparator
} from "@/components/ui/context-menu";

import type { SSHConfig } from "@/types/terminal";

export type DropPosition = 'before' | 'after' | 'inside';

export interface BackgroundTreeItem extends BackgroundSession {
  profileId: string;
  target: string;
}

export function isSshConfig(config: SessionNode["config"]): config is SSHConfig {
  return !!config && "authType" in config;
}

export function useBackgroundChildren(node?: SessionNode) {
  const config = import.meta.env.MODE !== "prototype" && node?.type === "ssh" && isSshConfig(node.config)
    ? node.config
    : undefined;
  const credentialUsername = useCredentialsStore((state) => state.getCredential(config?.credentialId)?.username);
  // Watch both the proxy/jump settings and the referenced account.
  useCredentialsStore((state) => config?.proxyId ? state.credentials : undefined);
  const route = useSshProfilesStore(() => getSshRouteKey(config?.proxyId));
  const target = config && typeof config.host === "string"
    ? getSshTmuxTargetKey({
      host: config.host,
      port: config.port,
      username: config.username || credentialUsername || "",
    }, route)
    : null;
  const tmux = useSshTmuxSessionsStore((state) => target && route !== null ? state.sessionsByTarget[target] : undefined);
  const agents = useAgentLists((state) => target && route !== null ? state[target]?.items : undefined);
  const sessions = useMemo<BackgroundSession[] | undefined>(() => {
    if (!tmux?.length && !agents?.length) return;
    return [
      ...(tmux ?? []).map((name) => ({ provider: "tmux" as const, name })),
      ...(agents ?? []).map(({ id, name }) => ({ provider: "agent" as const, name: id, agentName: name })),
    ];
  }, [tmux, agents]);
  return { target, sessions };
}

function dropIndicator(position?: DropPosition | null) {
  if (position === "before") return "top";
  if (position === "after") return "bottom";
  return position ?? undefined;
}

export function NodeRowContent({
  node, depth, isDragging, isOver, dropPos, isOverlay, isUploading, isSelected
}: {
  node: SessionNode, depth: number, isDragging?: boolean, isOver?: boolean, dropPos?: DropPosition | null, isOverlay?: boolean, isUploading?: boolean, isSelected?: boolean
}) {
  const isFolder = node.type === "folder";
  return (
    <div
      data-selected={isSelected && !isOverlay && !isUploading && !isOver && !isDragging}
      data-sort-drop={isOver && !isDragging ? dropIndicator(dropPos) : undefined}
      style={{ paddingLeft: depth * 14 + 6 }}
      className={cn(
        "session-row selectable-row flex items-center gap-2 py-1 px-2 rounded-md text-sm leading-5 relative border-y border-transparent",
        !IS_MOBILE && "cursor-default text-ui",
        !isOverlay && "group",
        IS_ANDROID && "min-h-11 pr-11",
        !IS_MOBILE && !node.isRoot && "pr-6",
        !isOverlay && !isSelected && !isUploading && !isOver && "hover:bg-list-hover",
        isOverlay && "h-full",
        isUploading && !isOverlay && "border-transfer-border bg-transfer text-transfer-foreground ring-1 ring-transfer-ring",
      )}
    >
      <div className="flex items-center gap-2 flex-1 min-w-0">
        {isFolder ? (
          <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
            {node.isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <Folder className={cn(
              "selection-icon h-4 w-4",
              IS_MOBILE && !isSelected
                ? node.isRoot ? "text-primary fill-primary/10" : "text-muted-foreground fill-muted-foreground/10"
                : "session-folder",
            )} />
          </div>
        ) : (
          <div className="selection-icon shrink-0 pl-[18px]">
            {node.type === "workspace-template"
              ? <LayoutTemplate className="h-4 w-4 connection-icon connection-icon-remote" />
              : node.type === "local"
              ? <Terminal className="h-4 w-4 connection-icon connection-icon-shell" />
              : node.type === "rdp"
              ? <AppWindow className="h-4 w-4 connection-icon connection-icon-remote" />
              : node.type === "vnc"
              ? <ScreenShare className="h-4 w-4 connection-icon connection-icon-remote" />
              : node.type === "serial"
              ? <Usb className="h-4 w-4 connection-icon connection-icon-device" />
              : node.type === "telnet"
              ? <Terminal className="h-4 w-4 connection-icon connection-icon-shell" />
              : <Server className={cn("h-4 w-4 connection-icon connection-icon-remote", isUploading && "text-transfer-icon animate-pulse")} />
            }
          </div>
        )}
        <HoverTooltip content={node.name}>
          <span
            className={cn(
              "selection-label truncate flex-1 select-none",
              (isFolder || IS_MOBILE) && "font-medium",
              node.isRoot ? "font-semibold text-foreground" : "session-node-label group-hover:text-foreground",
              isUploading && "text-transfer-foreground"
            )}
          >
            {node.name}
          </span>
        </HoverTooltip>
      </div>
    </div>
  );
}

export function BackgroundSessionLabel({ name, provider, agentName }: BackgroundSession) {
  return (
    <>
      <Radio className="h-4 w-4 shrink-0 connection-icon connection-icon-remote" />
      <span className="selection-label truncate select-none font-mono">{agentName || name}</span>
      <span className="ml-auto max-w-[45%] shrink-0 truncate text-xs text-muted-foreground">
        {provider === "agent" ? "Agent" : "tmux"}
      </span>
    </>
  );
}

function BackgroundSessionRow({ profileId, target, name, provider, agentName, depth, overId, dropPos, busy, isSelected, onSelect, onConnect, onRename, onDelete }: BackgroundTreeItem & {
  depth: number;
  overId: string | null;
  dropPos: DropPosition | null;
  busy: boolean;
  isSelected: boolean;
  onSelect: (item: BackgroundTreeItem) => void;
  onConnect: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const id = `background:${JSON.stringify([profileId, target, provider, name])}`;
  const item = { profileId, target, provider, name, agentName };
  const data = { backgroundSession: item };
  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging, active } = useDraggable({ id, data });
  const { setNodeRef: setDroppableRef, isOver } = useDroppable({ id, data });
  const label = backgroundLabel(item);
  const isDropTarget = isOver && !isDragging && overId === id;

  return (
    <div ref={setDroppableRef} className={cn("relative rounded-md", isDragging && "bg-primary/5")} data-session-node-row>
      <div
        ref={setDraggableRef}
        className={cn("relative rounded-md", isDragging && "opacity-drag-source")}
        data-sort-drop={isDropTarget ? dropIndicator(dropPos) : undefined}
      >
        <ContextMenu onOpenChange={(open) => { if (open) onSelect(item); }}>
          <ContextMenuTrigger asChild>
            <HoverTooltip content={label}>
              <button
                {...(!IS_MOBILE ? { ...attributes, ...listeners } : {})}
                type="button"
                data-selected={isSelected}
                className={cn(
                  "session-row flex w-full items-center gap-2 rounded-md border-y border-transparent px-2 py-1 text-left leading-5 text-muted-foreground hover:text-foreground",
                  // 拖动时 dnd-kit 会设置 aria-pressed，不能把它当成选中。
                  !isDragging && !isDropTarget && "selectable-row",
                  !isSelected && !isDropTarget && "hover:bg-list-hover",
                  IS_MOBILE ? "pr-9 text-sm" : "group cursor-default pr-6 text-ui",
                  IS_ANDROID && "min-h-11 pr-11",
                )}
                style={{ paddingLeft: depth * 14 + 24 }}
                aria-label={label}
                onClick={(event) => {
                  onSelect(item);
                  if (IS_ANDROID || event.detail === 0) onConnect();
                }}
                onDoubleClick={IS_ANDROID ? undefined : onConnect}
              >
                <BackgroundSessionLabel {...item} />
                {!IS_MOBILE && <SortGrip sorting={Boolean(active)} />}
              </button>
            </HoverTooltip>
          </ContextMenuTrigger>
          <ContextMenuContent className="w-44 text-xs">
            <ContextMenuItem className="py-1 text-xs" onSelect={onConnect}>
              <Terminal className="mr-2 h-4 w-4" /> {t("恢复后台会话")}
            </ContextMenuItem>
            <ContextMenuItem className="py-1 text-xs" disabled={busy} onSelect={onRename}>
              <Pencil className="mr-2 h-4 w-4" /> {t("重命名")}
            </ContextMenuItem>
            <ContextMenuItem variant="destructive" className="py-1 text-xs" disabled={busy} onSelect={onDelete}>
                <Trash2 className="mr-2 h-4 w-4" /> {t("结束远端后台会话…")}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        {IS_MOBILE && (
          <button
            {...attributes}
            {...listeners}
            type="button"
            tabIndex={-1}
            aria-label={t("拖动 {key} 调整顺序", { key: label })}
            className={cn("absolute inset-y-0 right-1 flex w-8 touch-none items-center justify-center rounded-md text-muted-foreground", IS_ANDROID && "right-0 w-11")}
          >
            {!active && <GripVertical className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

export function DraggableDroppableRow({
  node,
  depth,
  onAction,
  selectedBackground,
  onSelectBackground,
  onConnectBackground,
  onManageBackground,
  backgroundBusy,
  backgroundLoading,
  onSelect,
  onToggleFolder,
  overId,
  dropPos,
  isSelected,
  isBulkSelected,
}: {
  node: SessionNode;
  depth: number;
  onAction: (type: string, node: SessionNode) => void;
  selectedBackground: BackgroundTreeItem | null;
  onSelectBackground: (item: BackgroundTreeItem) => void;
  onConnectBackground: (node: SessionNode, target: string, name: string, provider: BackgroundProvider, agentName?: string | null) => void;
  onManageBackground: (type: "rename" | "delete", node: SessionNode, item: BackgroundSession, target: string) => void;
  backgroundBusy: boolean;
  backgroundLoading: boolean;
  onSelect: (node: SessionNode, event: MouseEvent<HTMLDivElement>) => void;
  onToggleFolder: (id: string) => void;
  overId: string | null;
  dropPos: DropPosition | null;
  isSelected: boolean;
  isBulkSelected: boolean;
}) {
  const { t } = useI18n();
  const { target: backgroundTarget, sessions: backgroundSessions } = useBackgroundChildren(node);
  const [backgroundExpanded, setBackgroundExpanded] = useState(true);
  const backgroundGroupId = useId();

  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging, active } = useDraggable({
    id: node.id,
    disabled: node.isRoot
  });

  const { setNodeRef: setDroppableRef, isOver } = useDroppable({
    id: node.id,
  });

  return (
    <ContextMenu>
      <ContextMenuTrigger>
        <div
          ref={setDroppableRef}
          className={cn("relative rounded-md", isDragging && "bg-primary/5")}
          aria-busy={backgroundLoading || undefined}
          data-session-node-row
          onClick={(event) => {
            onSelect(node, event);
            if (node.type === 'folder' && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
              onToggleFolder(node.id);
            } else if (IS_MOBILE && node.type !== 'folder') {
              onAction('connect', node);
            }
          }}
          onContextMenu={(event) => onSelect(node, event)}
          onDoubleClick={IS_ANDROID ? undefined : () => node.type !== 'folder' && onAction('connect', node)}
        >
          <div
            ref={setDraggableRef}
            role={node.type === "folder" ? "button" : undefined}
            {...(IS_ANDROID ? {} : { ...attributes, ...listeners })}
            aria-expanded={node.type === "folder" ? node.isExpanded : undefined}
            className={cn("group relative", isDragging && "opacity-drag-source", IS_MOBILE && backgroundLoading && "pr-6")}
          >
            <NodeRowContent
              node={node}
              depth={depth}
              isDragging={isDragging}
              isOver={isOver && overId === node.id}
              dropPos={overId === node.id ? dropPos : null}
              isSelected={isSelected}
            />
            {!IS_MOBILE && !node.isRoot && !backgroundLoading && <SortGrip sorting={Boolean(active)} />}
          </div>
          {IS_ANDROID && !node.isRoot && (
            <button
              type="button"
              {...attributes}
              {...listeners}
              aria-label={t("拖动 {key} 调整顺序", { key: node.name })}
              className="absolute inset-y-0 right-0 flex w-11 touch-none items-center justify-center text-muted-foreground"
              onPointerDown={(event) => {
                event.stopPropagation();
                listeners?.onPointerDown?.(event);
              }}
              onClick={(event) => event.stopPropagation()}
            >
              {!active && <GripVertical className="size-4" />}
            </button>
          )}
          {backgroundLoading && <LoaderCircle aria-hidden className={cn("pointer-events-none absolute top-1/2 right-2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground", IS_ANDROID && "right-11")} />}
          {backgroundSessions && (
            <button
              type="button"
              className={cn("absolute inset-y-0 flex w-[18px] items-center justify-center rounded text-muted-foreground hover:text-foreground", IS_ANDROID && "w-8")}
              style={{ left: depth * 14 + (IS_ANDROID ? 0 : 6) }}
              aria-label={t("{name} 的后台会话", { name: node.name })}
              aria-expanded={backgroundExpanded}
              aria-controls={backgroundGroupId}
              onClick={(event) => {
                event.stopPropagation();
                setBackgroundExpanded((expanded) => !expanded);
              }}
              onDoubleClick={(event) => event.stopPropagation()}
            >
              {backgroundExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-40 text-xs">
        {node.type === 'folder' ? (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('new-connection', node)}><Plus className="mr-2 h-4 w-4" /> {t("新建连接")}</ContextMenuItem>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('new-folder', node)}><FolderPlus className="mr-2 h-4 w-4" /> {t("新建子文件夹")}</ContextMenuItem>
          </>
        ) : node.type === 'workspace-template' ? (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('connect', node)}>
              <LayoutTemplate className="mr-2 h-4 w-4 connection-icon connection-icon-remote" />
              {t("连接")}
            </ContextMenuItem>
          </>
        ) : node.type === 'ssh' ? (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('connect', node)}><Terminal className="mr-2 h-4 w-4" /> {t("连接会话")}</ContextMenuItem>
            {backgroundTarget && !isBulkSelected && (
              <>
                <ContextMenuItem className="py-1 text-xs" disabled={backgroundBusy} onSelect={() => {
                  setBackgroundExpanded(true);
                  onAction('background-list', node);
                }}>
                  <RefreshCw className="mr-2 h-4 w-4" /> {t("获取后台会话列表")}
                </ContextMenuItem>
                <ContextMenuItem className="py-1 text-xs" disabled={backgroundBusy} onSelect={() => {
                  setBackgroundExpanded(true);
                  onAction('background-create', node);
                }}>
                  <Plus className="mr-2 h-4 w-4" /> {t("新建后台会话…")}
                </ContextMenuItem>
              </>
            )}
            {!IS_MOBILE && !isBulkSelected && (
              <>
                <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('sftp-upload', node)}><Upload className="mr-2 h-4 w-4" /> {t("上传文件")}</ContextMenuItem>
                <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('sftp-download', node)}><Download className="mr-2 h-4 w-4" /> {t("下载文件")}</ContextMenuItem>
              </>
            )}
          </>
        ) : node.type === 'local' ? (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('connect', node)}>
              <Terminal className="mr-2 h-4 w-4 connection-icon connection-icon-shell" />
              {t("连接")}
            </ContextMenuItem>
          </>
        ) : node.type === 'rdp' ? (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('connect', node)}><AppWindow className="mr-2 h-4 w-4" /> {t("连接")}</ContextMenuItem>
          </>
        ) : node.type === 'serial' ? (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('connect', node)}><Usb className="mr-2 h-4 w-4" /> {t("连接")}</ContextMenuItem>
          </>
        ) : node.type === 'telnet' ? (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('connect', node)}><Terminal className="mr-2 h-4 w-4" /> {t("连接")}</ContextMenuItem>
          </>
        ) : (
          <>
            <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('connect', node)}><ScreenShare className="mr-2 h-4 w-4" /> {t("连接")}</ContextMenuItem>
          </>
        )}
        <ContextMenuSeparator />
        {!isBulkSelected && node.type !== 'folder' && (
          <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('duplicate', node)}>
            <Copy className="mr-2 h-4 w-4" /> {t("复制")}
          </ContextMenuItem>
        )}
        {!isBulkSelected && <ContextMenuItem className="py-1 text-xs" onClick={() => onAction('edit', node)}><Pencil className="mr-2 h-4 w-4" /> {t("编辑")}</ContextMenuItem>}
        {!node.isRoot && <ContextMenuItem onClick={() => onAction('delete', node)} variant="destructive" className="py-1 text-xs"><Trash2 className="mr-2 h-4 w-4" /> {t("删除")}</ContextMenuItem>}
      </ContextMenuContent>
      {backgroundTarget && backgroundSessions && (
        <div id={backgroundGroupId} hidden={!backgroundExpanded}>
          {backgroundExpanded && backgroundSessions.map(({ name, provider, agentName }) => (
            <BackgroundSessionRow
              key={`${provider}:${name}`}
              provider={provider}
              agentName={agentName}
              name={name}
              profileId={node.id}
              target={backgroundTarget}
              depth={depth + 1}
              overId={overId}
              dropPos={dropPos}
              busy={backgroundBusy}
              isSelected={selectedBackground?.profileId === node.id && selectedBackground.target === backgroundTarget && selectedBackground.name === name && selectedBackground.provider === provider}
              onSelect={onSelectBackground}
              onConnect={() => onConnectBackground(node, backgroundTarget, name, provider, agentName)}
              onRename={() => onManageBackground("rename", node, { name, provider, agentName }, backgroundTarget)}
              onDelete={() => onManageBackground("delete", node, { name, provider, agentName }, backgroundTarget)}
            />
          ))}
        </div>
      )}
    </ContextMenu>
  );
}
