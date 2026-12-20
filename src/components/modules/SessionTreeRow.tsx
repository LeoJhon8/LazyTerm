import { HoverTooltip } from "@/components/ui/tooltip";
import { useState, useId, type MouseEvent } from "react";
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

import { cn } from "@/lib/utils";
import { IS_ANDROID, IS_MOBILE } from "@/lib/platform";
import { type SessionNode } from "@/store/ssh-profiles";
import { useCredentialsStore } from "@/store/credentials";
import { getSshTmuxTargetKey, useSshTmuxSessionsStore } from "@/store/ssh-tmux-sessions";
import { useI18n } from "@/i18n";
import {
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger, ContextMenuSeparator
} from "@/components/ui/context-menu";

import type { SSHConfig } from "@/types/terminal";

export type DropPosition = 'before' | 'after' | 'inside';

export interface TmuxDragItem {
  profileId: string;
  target: string;
  name: string;
}

export function isSshConfig(config: SessionNode["config"]): config is SSHConfig {
  return !!config && "authType" in config;
}

export const sessionDragOverlayClass = "bg-background border shadow-xl opacity-90 w-60 z-50 pointer-events-none";

function getDropIndicatorClass(position?: DropPosition | null): string | undefined {
  switch (position) {
    case 'before':
      return "before:content-[''] before:absolute before:-top-px before:left-0 before:right-0 before:h-0.5 before:bg-primary before:z-100 bg-primary/8";
    case 'after':
      return "after:content-[''] after:absolute after:-bottom-px after:left-0 after:right-0 after:h-0.5 after:bg-primary after:z-100 bg-primary/8";
    case 'inside':
      return "bg-primary/15 ring-1 ring-primary/40 ring-inset";
  }
}

export function NodeRowContent({
  node, depth, isDragging, isOver, dropPos, isOverlay, isUploading, isSelected
}: {
  node: SessionNode, depth: number, isDragging?: boolean, isOver?: boolean, dropPos?: DropPosition | null, isOverlay?: boolean, isUploading?: boolean, isSelected?: boolean
}) {
  const isFolder = node.type === "folder";
  return (
    <div
      style={{ paddingLeft: `${isOverlay ? 8 : depth * 14 + 6}px` }}
      className={cn(
        "session-row flex items-center gap-2 py-1 px-2 rounded-md text-sm leading-5 relative border-y border-transparent",
        !IS_MOBILE && "text-ui",
        !isOverlay && "group",
        IS_ANDROID && !isOverlay && "min-h-11 pr-11",
        !isOverlay && !isSelected && (IS_MOBILE ? "hover:bg-accent/50" : "hover:bg-(--desktop-hover)"),
        isSelected && !isOverlay && "session-row-selected",
        isOverlay && sessionDragOverlayClass,
        isUploading && !isOverlay && "border-transfer-border bg-transfer text-transfer-foreground ring-1 ring-transfer-ring",

        // 放置指示器
        isOver && !isDragging && getDropIndicatorClass(dropPos),
      )}
    >
      <div className={cn(
        "flex items-center gap-2 flex-1 min-w-0",
        !IS_MOBILE && !isOverlay && depth > 0 && "session-branch",
      )}>
        {isFolder ? (
          <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
            {node.isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <Folder className={cn(
              "h-4 w-4",
              IS_MOBILE
                ? node.isRoot ? "text-primary fill-primary/10" : "text-muted-foreground fill-muted-foreground/10"
                : "session-folder",
            )} />
          </div>
        ) : (
          <div className="shrink-0 pl-[18px]">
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
              "truncate flex-1 select-none",
              node.isRoot ? "font-semibold text-foreground" : "session-node-label group-hover:text-foreground",
              !node.isRoot && (isFolder || IS_MOBILE || isSelected) && "font-medium",
              isSelected && !node.isRoot && "text-foreground",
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

export function TmuxSessionLabel({ name }: { name: string }) {
  return (
    <>
      <Radio className="h-4 w-4 shrink-0 connection-icon connection-icon-remote" />
      <span className="truncate select-none font-mono">{name}</span>
    </>
  );
}

function TmuxSessionRow({ profileId, target, name, depth, overId, dropPos, busy, onConnect, onDelete }: TmuxDragItem & {
  depth: number;
  overId: string | null;
  dropPos: DropPosition | null;
  busy: boolean;
  onConnect: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const id = `tmux:${JSON.stringify([profileId, target, name])}`;
  const data = { tmuxSession: { profileId, target, name } };
  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({ id, data });
  const { setNodeRef: setDroppableRef, isOver } = useDroppable({ id, data });
  const label = t("tmux 会话：{name}", { name });

  return (
    <div ref={setDroppableRef} className="relative">
      <div ref={setDraggableRef} className={cn("relative rounded-md", isDragging && "opacity-20", isOver && !isDragging && overId === id && getDropIndicatorClass(dropPos))}>
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <HoverTooltip content={label}>
              <button
                {...(!IS_MOBILE ? { ...attributes, ...listeners } : {})}
                type="button"
                className={cn("session-row flex w-full items-center gap-2 rounded-md border-y border-transparent px-2 py-1 text-left leading-5 text-muted-foreground hover:bg-accent/50 hover:text-foreground", IS_MOBILE ? "pr-9 text-sm" : "text-ui", IS_ANDROID && "min-h-11 pr-11")}
                style={{ paddingLeft: depth * 14 + 24 }}
                aria-label={label}
                onClick={(event) => {
                  if (IS_ANDROID || event.detail === 0) onConnect();
                }}
                onDoubleClick={IS_ANDROID ? undefined : onConnect}
              >
                <TmuxSessionLabel name={name} />
              </button>
            </HoverTooltip>
          </ContextMenuTrigger>
          <ContextMenuContent className="w-44 text-xs">
            <ContextMenuItem className="py-1 text-xs" onSelect={onConnect}>
              <Terminal className="mr-2 h-4 w-4" /> {t("连接会话")}
            </ContextMenuItem>
            <ContextMenuItem className="py-1 text-xs text-destructive focus:text-destructive" disabled={busy} onSelect={onDelete}>
              <Trash2 className="mr-2 h-4 w-4" /> {t("删除 tmux 会话…")}
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        {IS_MOBILE && (
          <button
            {...attributes}
            {...listeners}
            type="button"
            tabIndex={-1}
            aria-label={t("拖动 {key} 调整顺序", { key: name })}
            className={cn("absolute inset-y-0 right-1 flex w-8 touch-none items-center justify-center rounded-md text-muted-foreground", IS_ANDROID && "right-0 w-11")}
          >
            <GripVertical className="h-4 w-4" />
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
  onConnectTmux,
  onDeleteTmux,
  tmuxBusy,
  tmuxLoading,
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
  onConnectTmux: (node: SessionNode, target: string, name: string) => void;
  onDeleteTmux: (node: SessionNode, name: string) => void;
  tmuxBusy: boolean;
  tmuxLoading: boolean;
  onSelect: (node: SessionNode, event: MouseEvent<HTMLDivElement>) => void;
  onToggleFolder: (id: string) => void;
  overId: string | null;
  dropPos: DropPosition | null;
  isSelected: boolean;
  isBulkSelected: boolean;
}) {
  const { t } = useI18n();
  const sshConfig = import.meta.env.MODE !== "demo" && node.type === "ssh" && isSshConfig(node.config)
    ? node.config
    : undefined;
  const credentialUsername = useCredentialsStore((state) => state.getCredential(sshConfig?.credentialId)?.username);
  const tmuxTarget = sshConfig && typeof sshConfig.host === "string"
    ? getSshTmuxTargetKey({
      host: sshConfig.host,
      port: sshConfig.port,
      username: sshConfig.username || credentialUsername || "",
    })
    : null;
  const tmuxSessions = useSshTmuxSessionsStore((state) => tmuxTarget ? state.sessionsByTarget[tmuxTarget] : undefined);
  const [tmuxExpanded, setTmuxExpanded] = useState(true);
  const tmuxGroupId = useId();

  const { attributes, listeners, setNodeRef: setDraggableRef, isDragging } = useDraggable({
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
          className="relative"
          aria-busy={tmuxLoading || undefined}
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
          <div ref={setDraggableRef} {...(IS_ANDROID ? {} : { ...attributes, ...listeners })} className={cn(isDragging && "opacity-20", tmuxLoading && "pr-6")}>
            <NodeRowContent
              node={node}
              depth={depth}
              isDragging={isDragging}
              isOver={isOver && overId === node.id}
              dropPos={overId === node.id ? dropPos : null}
              isSelected={isSelected}
            />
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
              <GripVertical className="size-4" />
            </button>
          )}
          {tmuxLoading && <LoaderCircle aria-hidden className={cn("pointer-events-none absolute top-1/2 right-2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground", IS_ANDROID && "right-11")} />}
          {tmuxSessions && (
            <button
              type="button"
              className={cn("absolute inset-y-0 flex w-[18px] items-center justify-center rounded text-muted-foreground hover:text-foreground", IS_ANDROID && "w-8")}
              style={{ left: depth * 14 + (IS_ANDROID ? 0 : 6) }}
              aria-label={t("{name} 的 tmux 会话", { name: node.name })}
              aria-expanded={tmuxExpanded}
              aria-controls={tmuxGroupId}
              onClick={(event) => {
                event.stopPropagation();
                setTmuxExpanded((expanded) => !expanded);
              }}
              onDoubleClick={(event) => event.stopPropagation()}
            >
              {tmuxExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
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
            {tmuxTarget && !isBulkSelected && (
              <>
                <ContextMenuItem className="py-1 text-xs" disabled={tmuxBusy} onSelect={() => {
                  setTmuxExpanded(true);
                  onAction('tmux-list', node);
                }}>
                  <RefreshCw className="mr-2 h-4 w-4" /> {t("获取 tmux 列表")}
                </ContextMenuItem>
                <ContextMenuItem className="py-1 text-xs" disabled={tmuxBusy} onSelect={() => {
                  setTmuxExpanded(true);
                  onAction('tmux-create', node);
                }}>
                  <Plus className="mr-2 h-4 w-4" /> {t("新建 tmux 会话…")}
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
        {!node.isRoot && <ContextMenuItem onClick={() => onAction('delete', node)} className="py-1 text-xs text-destructive"><Trash2 className="mr-2 h-4 w-4" /> {t("删除")}</ContextMenuItem>}
      </ContextMenuContent>
      {tmuxTarget && tmuxSessions && (
        <div id={tmuxGroupId} hidden={!tmuxExpanded}>
          {tmuxExpanded && tmuxSessions.map((name) => (
            <TmuxSessionRow
              key={name}
              name={name}
              profileId={node.id}
              target={tmuxTarget}
              depth={depth + 1}
              overId={overId}
              dropPos={dropPos}
              busy={tmuxBusy}
              onConnect={() => onConnectTmux(node, tmuxTarget, name)}
              onDelete={() => onDeleteTmux(node, name)}
            />
          ))}
        </div>
      )}
    </ContextMenu>
  );
}
