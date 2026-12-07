import { HoverTooltip } from "@/components/ui/tooltip";
import { useState, useMemo, useEffect, useId, useRef, type MouseEvent } from "react";
import { 
  DndContext, closestCenter, pointerWithin, PointerSensor, useSensor, useSensors, DragOverlay,
  useDraggable, useDroppable, type Active, type CollisionDetection, type DataRef, type DragMoveEvent
} from "@dnd-kit/core";
import { 
  Folder, Server, ChevronRight, ChevronDown, Plus, FolderPlus, Zap,
  Copy, Pencil, Trash2, Terminal, Upload, Download, AppWindow, ScreenShare, Usb,
  GripVertical, LayoutTemplate, LoaderCircle, Radio, RefreshCw
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ScrollEdgeHints } from "@/components/ui/scroll-edge-hints";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { IS_ANDROID, IS_SSH_BACKGROUND_MODE_SUPPORTED, isAndroidConnectionType } from "@/lib/platform";
import { useSshProfilesStore, type SessionNode } from "@/store/ssh-profiles";
import { resolveSshCredential, secureConnectionConfig, useCredentialsStore } from "@/store/credentials";
import { getSshTmuxTargetKey, moveCachedSshTmuxSession, useSshTmuxSessionsStore } from "@/store/ssh-tmux-sessions";
import { useI18n } from "@/i18n";
import { useTabsStore } from "@/store/tabs";
import { usePanesStore } from "@/store/panes";
import { SshTmuxSessionDialog, type SshTmuxDialogRequest } from "@/components/dialogs/SshTmuxSessionDialog";
import { RdpConnectDialog } from "@/components/dialogs/RdpConnectDialog";
import { VncConnectDialog } from "@/components/dialogs/VncConnectDialog";
import { SerialConnectDialog } from "@/components/dialogs/SerialConnectDialog";
import { TelnetConnectDialog } from "@/components/dialogs/TelnetConnectDialog";
import { SftpUploadDialog } from "@/components/dialogs/SftpUploadDialog";
import { SftpDownloadDialog } from "@/components/dialogs/SftpDownloadDialog";
import { NewConnectionDialog } from "@/components/dialogs/NewConnectionDialog";
import { QuickConnectDialog } from "@/components/dialogs/QuickConnectDialog";
import { LocalForm, SshForm } from "@/components/dialogs/connection-forms";
import { 
  ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger, ContextMenuSeparator 
} from "@/components/ui/context-menu";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

import type { RDPConfig, SSHConfig, VNCConfig, SerialConfig, TelnetConfig, LocalConfig } from "@/types/terminal";

import { useDialogState } from "@/hooks/useDialogState";
import { resolveRdpBackend } from "@/lib/rdp-backend";
import { getErrorMessage } from "@/lib/errorUtils";
import { useSettingsStore } from "@/store/settings";
import { logger } from "@/lib/logger";
import { getSessionCredentialId, launchWorkspaceTemplate } from "@/lib/workspace-template";
import { launchWorkspaceWithSession, type NewTerminalSession } from "@/lib/session-launch";
import { hasInlineProfileCredential, migrateProfileCredentials } from "@/services/credentialProfileMigration";
import { isConnectionFailure } from "@/services/connection/connectionErrors";
import { findOpenSshTmuxSession, manageSshTmuxSessions, type SshTmuxSessionAction } from "@/services/connection/sshTmuxSessions";
import type { WorkspaceTemplateDefinition } from "@/types/workspace-template";
import { toast } from "@/components/ui/toast";
import { ModuleSearchHeader } from "./ModuleSearchHeader";

type DropPosition = 'before' | 'after' | 'inside';

interface TmuxDragItem {
  profileId: string;
  target: string;
  name: string;
}

function getTmuxDragItem(data: DataRef): TmuxDragItem | undefined {
  return data.current?.tmuxSession;
}

function canDropSession(source?: TmuxDragItem, destination?: TmuxDragItem): boolean {
  if (!source || !destination) return !source && !destination;
  return source.profileId === destination.profileId && source.target === destination.target;
}

function isSshConfig(config: SessionNode["config"]): config is SSHConfig {
  return !!config && "authType" in config;
}

function canReplaceProfileCredential(profileId: string, credentialId: string): boolean {
  const { nodes } = useSshProfilesStore.getState();
  const currentConfig = nodes.find((node) => node.id === profileId)?.config;
  if (!currentConfig || !("credentialId" in currentConfig) || currentConfig.credentialId !== credentialId) {
    return false;
  }

  return !nodes.some((node) => {
    if (node.id === profileId || !node.config) return false;
    if (node.type === "workspace-template") {
      const template = node.config as WorkspaceTemplateDefinition;
      return template.sessions.some((session) => getSessionCredentialId(session) === credentialId);
    }
    return "credentialId" in node.config && node.config.credentialId === credentialId;
  }) && !useTabsStore.getState().sessions.some((session) => getSessionCredentialId(session) === credentialId);
}

const pointerFirstCollisionDetection: CollisionDetection = (args) => {
  const source = getTmuxDragItem(args.active.data);
  const droppableContainers = args.droppableContainers.filter(({ data }) => canDropSession(source, getTmuxDragItem(data)));
  const scopedArgs = { ...args, droppableContainers };
  const pointerCollisions = pointerWithin(scopedArgs);
  return source || pointerCollisions.length > 0 ? pointerCollisions : closestCenter(scopedArgs);
};

function getSortedFlattenedNodes(
  nodes: SessionNode[],
  parentId: string | null = null,
  depth = 0,
  visitedIds = new Set<string>(),
): (SessionNode & { depth: number })[] {
  return nodes
    .filter(n => n.parentId === parentId)
    .sort((a, b) => a.order - b.order)
    .reduce((acc, node) => {
      if (visitedIds.has(node.id)) return acc;
      visitedIds.add(node.id);
      acc.push({ ...node, depth });
      if (node.type === 'folder' && node.isExpanded) {
        acc.push(...getSortedFlattenedNodes(nodes, node.id, depth + 1, visitedIds));
      }
      return acc;
    }, [] as (SessionNode & { depth: number })[]);
}

function matchesSessionQuery(node: SessionNode, normalizedQuery: string): boolean {
  if (node.name.toLowerCase().includes(normalizedQuery)) {
    return true;
  }
  const config = node.config as Record<string, unknown> | undefined;
  if (!config) return false;
  for (const field of ["host", "username", "port", "command"] as const) {
    const value = config[field];
    const text = field === "port" && typeof value === "number" ? String(value) : value;
    if (typeof text === "string" && text.toLowerCase().includes(normalizedQuery)) {
      return true;
    }
  }
  return false;
}

function getFilteredFlattenedNodes(
  nodes: SessionNode[],
  normalizedQuery: string,
  collapsedFolderIds: ReadonlySet<string>,
): (SessionNode & { depth: number })[] {
  if (!normalizedQuery) {
    return getSortedFlattenedNodes(nodes);
  }

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const includedIds = new Set<string>();

  for (const node of nodes) {
    if (node.isRoot || !matchesSessionQuery(node, normalizedQuery)) continue;

    let current: SessionNode | undefined = node;
    while (current && !includedIds.has(current.id)) {
      includedIds.add(current.id);
      current = current.parentId ? byId.get(current.parentId) : undefined;
    }
  }

  const filteredNodes = nodes
    .filter((node) => includedIds.has(node.id))
    .map((node) => node.type === "folder"
      ? { ...node, isExpanded: !collapsedFolderIds.has(node.id) }
      : node);
  return getSortedFlattenedNodes(filteredNodes);
}

function getDropPosition(
  node: SessionNode | undefined,
  pointerY: number | null,
  activeRect: { top: number; height: number } | null | undefined,
  overRect: { top: number; height: number } | null | undefined,
): DropPosition | null {
  if (!activeRect || !overRect) return null;

  if (node?.isRoot) {
    return 'inside';
  }

  const activeCenterY = activeRect.top + activeRect.height / 2;
  const relativeY = (pointerY ?? activeCenterY) - overRect.top;

  if (node?.type === 'folder') {
    if (relativeY < overRect.height * 0.2) return 'before';
    if (relativeY > overRect.height * 0.8) return 'after';
    return 'inside';
  }

  return relativeY < overRect.height * 0.5 ? 'before' : 'after';
}

const sessionDragOverlayClass = "bg-background border shadow-xl opacity-90 w-60 z-50 pointer-events-none";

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

function NodeRowContent({ 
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
        !isOverlay && "group",
        !isOverlay && !isSelected && "hover:bg-accent/50",
        isSelected && !isOverlay && "session-row-selected",
        isOverlay && sessionDragOverlayClass,
        isUploading && !isOverlay && "border-slate-300/80 bg-amber-100/80 text-amber-950 ring-1 ring-amber-300/80 dark:border-cyan-400/40 dark:bg-cyan-500/16 dark:text-cyan-50 dark:ring-cyan-400/45",
        
        // 放置指示器
        isOver && !isDragging && getDropIndicatorClass(dropPos),
      )}
    >
      <div className="flex items-center gap-2 flex-1 min-w-0">
        {isFolder ? (
          <div className="flex shrink-0 items-center gap-1 text-muted-foreground">
            {node.isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            <Folder className={cn("h-4 w-4", node.isRoot ? "text-primary fill-primary/10" : "text-muted-foreground fill-muted-foreground/10")} />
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
              : <Server className={cn("h-4 w-4 connection-icon connection-icon-remote", isUploading && "text-amber-700 dark:text-cyan-300 animate-pulse")} />
            }
          </div>
        )}
        <HoverTooltip content={node.name}>
          <span
            className={cn(
              "truncate flex-1 select-none",
              node.isRoot ? "font-semibold text-foreground" : "font-medium text-muted-foreground group-hover:text-foreground",
              isSelected && !node.isRoot && "text-foreground",
              isUploading && "text-amber-950 dark:text-cyan-50"
            )}
          >
            {node.name}
          </span>
        </HoverTooltip>
      </div>
    </div>
  );
}

function TmuxSessionLabel({ name }: { name: string }) {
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
                {...(!IS_ANDROID ? { ...attributes, ...listeners } : {})}
                type="button"
                className={cn("session-row flex w-full items-center gap-2 rounded-md border-y border-transparent px-2 py-1 text-left text-sm leading-5 text-muted-foreground hover:bg-accent/50 hover:text-foreground", IS_ANDROID && "pr-9")}
                style={{ paddingLeft: depth * 14 + 24 }}
                aria-label={label}
                onClick={(event) => {
                  if (event.detail === 0) onConnect();
                }}
                onDoubleClick={onConnect}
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
        {IS_ANDROID && (
          <button
            {...attributes}
            {...listeners}
            type="button"
            tabIndex={-1}
            aria-label={t("拖动 {key} 调整顺序", { key: name })}
            className="absolute inset-y-0 right-1 flex w-8 touch-none items-center justify-center rounded-md text-muted-foreground"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function DraggableDroppableRow({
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
  const sshConfig = IS_SSH_BACKGROUND_MODE_SUPPORTED && import.meta.env.MODE !== "demo" && node.type === "ssh" && isSshConfig(node.config)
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
            } else if (IS_ANDROID && node.type !== 'folder') {
              onAction('connect', node);
            }
          }}
          onContextMenu={(event) => onSelect(node, event)}
          onDoubleClick={() => node.type !== 'folder' && onAction('connect', node)}
        >
          <div ref={setDraggableRef} {...attributes} {...listeners} className={cn(isDragging && "opacity-20", tmuxLoading && "pr-6")}>
            <NodeRowContent 
              node={node} 
              depth={depth} 
              isDragging={isDragging} 
              isOver={isOver && overId === node.id} 
              dropPos={overId === node.id ? dropPos : null} 
              isSelected={isSelected}
            />
          </div>
          {tmuxLoading && <LoaderCircle aria-hidden className="pointer-events-none absolute top-1/2 right-2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
          {tmuxSessions && (
            <button
              type="button"
              className="absolute inset-y-0 flex w-[18px] items-center justify-center rounded text-muted-foreground hover:text-foreground"
              style={{ left: depth * 14 + 6 }}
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
            {!IS_ANDROID && !isBulkSelected && (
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

export function SessionModule({ onTmuxSessionOpen }: { onTmuxSessionOpen?: () => void }) {
  const [scrollViewport, setScrollViewport] = useState<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedSearchFolderIds, setCollapsedSearchFolderIds] = useState(() => new Set<string>());
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const { locale, t } = useI18n();
  const { nodes, addFolder, addProfile, duplicateProfile, removeNodes, updateNode, toggleFolder, moveNode, ensureRoot, syncRootFolderName } = useSshProfilesStore();
  const [tmuxDialog, setTmuxDialog] = useState<{
    nodeId: string;
    config: SSHConfig;
    request: SshTmuxDialogRequest;
    target: string;
  } | null>(null);
  const [tmuxBusyNodeId, setTmuxBusyNodeId] = useState<string | null>(null);
  const tmuxOperation = useRef<AbortController | null>(null);

  useEffect(() => () => tmuxOperation.current?.abort(), []);

  // 拖拽状态
  const [dragState, setDragState] = useState<{
    activeId: string | null;
    tmuxName: string | undefined;
    overId: string | null;
    dropPos: DropPosition | null;
  }>({ activeId: null, tmuxName: undefined, overId: null, dropPos: null });
  const pointerYRef = useRef<number | null>(null);

  // 弹窗状态管理
  const dialog = useDialogState();
  const [tempName, setTempName] = useState("");
  const [targetNode, setTargetNode] = useState<SessionNode | null>(null);
  const [editNode, setEditNode] = useState<SessionNode | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectionAnchorId, setSelectionAnchorId] = useState<string | null>(null);
  const [pendingDeleteNodeIds, setPendingDeleteNodeIds] = useState<string[]>([]);

  const saveRemoteProfile = async (
    type: "ssh" | "rdp" | "vnc",
    config: SSHConfig | RDPConfig | VNCConfig,
    parentId: string | null,
    editing: SessionNode | null,
  ) => {
    try {
      const secured = await secureConnectionConfig(
        type,
        config,
        editing ? (id) => canReplaceProfileCredential(editing.id, id) : undefined,
      );
      if (editing) {
        updateNode(editing.id, { config: secured, name: config.nickname || config.host });
      } else if (parentId) {
        addProfile(type, secured, parentId);
      }
      dialog.close();
    } catch (error) {
      logger.error("FE/session/save-profile", "保存远程会话凭据失败", { error });
    }
  };
  const [sftpNode, setSftpNode] = useState<SessionNode | null>(null);
  const [initialQuickConnectType, setInitialQuickConnectType] = useState<string | null>(null);

  useEffect(() => { 
    ensureRoot(); 
    syncRootFolderName();
  }, [ensureRoot, syncRootFolderName, locale]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const sortedNodes = useMemo(() => {
    const flattened = getFilteredFlattenedNodes(nodes, normalizedSearchQuery, collapsedSearchFolderIds);
    return IS_ANDROID
      ? flattened.filter((node) => node.type === "folder" || isAndroidConnectionType(node.type))
      : flattened;
  }, [nodes, normalizedSearchQuery, collapsedSearchFolderIds]);

  const handleSearchChange = (query: string) => {
    setSearchQuery(query);
    if (query.trim().toLowerCase() !== normalizedSearchQuery) {
      setCollapsedSearchFolderIds(new Set());
    }
  };

  const handleFolderToggle = (id: string) => {
    if (!normalizedSearchQuery) {
      toggleFolder(id);
      return;
    }

    setCollapsedSearchFolderIds((previous) => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const selectedNodeIdSet = useMemo(() => new Set(selectedNodeIds), [selectedNodeIds]);
  const deleteTargetNodes = useMemo(() => {
    const targetIdSet = new Set(pendingDeleteNodeIds);
    return nodes.filter((node) => targetIdSet.has(node.id) && !node.isRoot);
  }, [nodes, pendingDeleteNodeIds]);
  const deleteTargetName = deleteTargetNodes.length === 1
    ? deleteTargetNodes[0].name
    : locale === "zh-CN"
      ? `${deleteTargetNodes.length} 个项目`
      : `${deleteTargetNodes.length} selected items`;

  const activeDragNode = useMemo(
    () => (dragState.activeId ? nodes.find((node) => node.id === dragState.activeId) ?? null : null),
    [dragState.activeId, nodes]
  );

  useEffect(() => {
    const existingIds = new Set(nodes.map((node) => node.id));
    setSelectedNodeIds((prev) => prev.filter((id) => existingIds.has(id)));
    setSelectionAnchorId((prev) => (prev && existingIds.has(prev) ? prev : null));
  }, [nodes]);

  useEffect(() => {
    if (selectedNodeIds.length === 0) return;

    const clearSelection = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-session-node-row]")) return;
      if (target.closest('[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]')) return;

      setSelectedNodeIds([]);
      setSelectionAnchorId(null);
    };

    document.addEventListener("pointerdown", clearSelection);
    return () => document.removeEventListener("pointerdown", clearSelection);
  }, [selectedNodeIds.length]);

  useEffect(() => {
    if (!dragState.activeId) {
      pointerYRef.current = null;
      return;
    }

    const updatePointerPosition = (event: PointerEvent) => {
      pointerYRef.current = event.clientY;
    };

    document.addEventListener("pointermove", updatePointerPosition, true);
    return () => document.removeEventListener("pointermove", updatePointerPosition, true);
  }, [dragState.activeId]);

  const isRdpConfig = (config: SessionNode["config"]): config is RDPConfig => {
    return !!config && "username" in config && !("authType" in config);
  };

  const isVncConfig = (config: SessionNode["config"]): config is VNCConfig => {
    return !!config && !("username" in config) && !("authType" in config) && !("baudRate" in config);
  };

  const isSerialConfig = (config: SessionNode["config"]): config is SerialConfig => {
    return !!config && "baudRate" in config;
  };

  const isTelnetConfig = (config: SessionNode["config"]): config is TelnetConfig => {
    return !!config && !("baudRate" in config) && !("authType" in config) && !("username" in config) && "host" in config && "port" in config;
  };

  const updateDragState = (
    active: Active | null,
    overId: string | null,
    dropPos: DropPosition | null,
  ) => {
    const activeId = (active?.id as string | undefined) ?? null;
    const tmuxName = active ? getTmuxDragItem(active.data)?.name : undefined;
    setDragState((prev) => {
      if (prev.activeId === activeId && prev.tmuxName === tmuxName && prev.overId === overId && prev.dropPos === dropPos) {
        return prev;
      }
      return { activeId, tmuxName, overId, dropPos };
    });
  };

  const getDragDestination = ({ active, over }: Pick<DragMoveEvent, "active" | "over">) => {
    if (!over || active.id === over.id) return null;
    const source = getTmuxDragItem(active.data);
    const destination = getTmuxDragItem(over.data);
    if (!canDropSession(source, destination)) return null;

    const overNode = destination ? undefined : nodes.find((node) => node.id === over.id);
    if (!destination && !overNode) return null;
    const activeRect = active.rect.current.translated ?? active.rect.current.initial;
    const position = getDropPosition(overNode, pointerYRef.current, activeRect, over.rect);
    return position ? { source, destination, overId: over.id as string, position } : null;
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const drop = getDragDestination(event);
    updateDragState(event.active, drop?.overId ?? null, drop?.position ?? null);
  };

  const openDialog = (type: Parameters<typeof dialog.open>[0], node: SessionNode | null = null) => {
    setTargetNode(node);
    if (node) {
      setTempName(node.name);
    } else {
      setTempName("");
    }
    dialog.open(type, node?.id ?? null, node?.type === 'folder' ? node.name : "");
  };

  const handleSelectNode = (node: SessionNode, event: MouseEvent<HTMLDivElement>) => {
    if (node.isRoot) {
      setSelectedNodeIds([]);
      setSelectionAnchorId(null);
      return;
    }

    if (event.shiftKey && selectionAnchorId) {
      const visibleSelectableIds = sortedNodes
        .filter((candidate) => !candidate.isRoot)
        .map((candidate) => candidate.id);
      const anchorIndex = visibleSelectableIds.indexOf(selectionAnchorId);
      const nodeIndex = visibleSelectableIds.indexOf(node.id);

      if (anchorIndex !== -1 && nodeIndex !== -1) {
        const start = Math.min(anchorIndex, nodeIndex);
        const end = Math.max(anchorIndex, nodeIndex);
        setSelectedNodeIds(visibleSelectableIds.slice(start, end + 1));
        return;
      }
    }

    if (event.ctrlKey || event.metaKey) {
      setSelectedNodeIds((prev) => {
        if (prev.includes(node.id)) {
          return prev.filter((id) => id !== node.id);
        }
        return [...prev, node.id];
      });
      setSelectionAnchorId(node.id);
      return;
    }

    if (event.type === "contextmenu" && selectedNodeIdSet.has(node.id)) {
      return;
    }

    setSelectedNodeIds([node.id]);
    setSelectionAnchorId(node.id);
  };

  const getSessionDataForNode = (node: SessionNode): NewTerminalSession | null => {
    if (!node.config) {
      return null;
    }

    if (node.type === "ssh" && isSshConfig(node.config)) {
      return { title: node.name, type: "ssh", host: node.config.host, config: { host: node.config.host, port: node.config.port, sshConfig: node.config } };
    }

    if (node.type === "local" && node.config) {
      const localConfig = node.config as LocalConfig;
      return {
        title: node.name,
        type: "local",
        cwd: localConfig.cwd,
        config: localConfig,
      };
    }

    if (node.type === "rdp" && isRdpConfig(node.config)) {
      const backend = resolveRdpBackend(useSettingsStore.getState().rdpBackend);
      const rdpConfig = { ...node.config, backend };
      return { title: node.name, type: "rdp", host: rdpConfig.host, config: { host: rdpConfig.host, port: rdpConfig.port, rdpConfig } };
    }

    if (node.type === "vnc" && isVncConfig(node.config)) {
      return { title: node.name, type: "vnc", host: node.config.host, config: { host: node.config.host, port: node.config.port, vncConfig: node.config } };
    }

    if (node.type === "serial" && isSerialConfig(node.config)) {
      return { title: node.name, type: "serial", host: node.config.port, config: { serialConfig: node.config } };
    }

    if (node.type === "telnet" && isTelnetConfig(node.config)) {
      return { title: node.name, type: "telnet", host: node.config.host, config: { telnetConfig: node.config } };
    }

    return null;
  };

  const connectTmuxSession = (node: SessionNode, target: string, name: string) => {
    const sessionData = getSessionDataForNode(node);
    if (!sessionData || sessionData.type !== "ssh") return;

    const tabs = useTabsStore.getState();
    const panes = usePanesStore.getState();
    const existing = findOpenSshTmuxSession(target, name);

    if (existing) {
      for (const tab of tabs.tabs) {
        const pane = panes.getAllLeaves(tab.id).find((leaf) => leaf.sessionId === existing.id);
        if (!pane) continue;
        tabs.setActiveTabId(tab.id);
        panes.focusPane(pane.id);
        onTmuxSessionOpen?.();
        requestAnimationFrame(() => window.dispatchEvent(new Event("lazy-term-focus")));
        return;
      }
    }

    launchWorkspaceWithSession({
      ...sessionData,
      sshBackgroundModeEnabled: true,
      sshTmuxPersistenceEnabled: true,
      sshTmuxSessionName: name,
      sshTmuxAttachOnly: true,
    });
    onTmuxSessionOpen?.();
  };

  const runTmuxAction = async (nodeId: string, config: SSHConfig, action: SshTmuxSessionAction) => {
    if (tmuxOperation.current) return;
    const operation = new AbortController();
    tmuxOperation.current = operation;
    setTmuxBusyNodeId(nodeId);
    try {
      const result = await manageSshTmuxSessions(config, action, operation.signal);
      if (!result) return;
      if (action.type === "list" && result.capability) {
        if (result.capability.available) {
          toast.success(t("已获取 {count} 个 tmux 会话。", { count: result.capability.sessions.length }));
        } else {
          toast.info(t("远端未安装 tmux。"));
        }
      } else if (action.type === "create") {
        toast.success(t("已创建 tmux 会话 {name}。", { name: action.name }));
      } else if (action.type === "delete") {
        toast.success(t("已移除 tmux 会话 {name}。", { name: action.name }));
      }
    } catch (error) {
      const details = { error: isConnectionFailure(error) ? error.technicalDetails : getErrorMessage(error) };
      const message = action.type === "list"
        ? t("获取 tmux 列表失败（{error}）", details)
        : action.type === "create"
          ? t("新建 tmux 会话失败（{error}）", details)
          : t("结束远端会话失败：{error}", details);
      toast.error(message);
    } finally {
      tmuxOperation.current = null;
      if (!operation.signal.aborted) setTmuxBusyNodeId(null);
    }
  };

  const openTmuxDialog = (node: SessionNode, request: SshTmuxDialogRequest) => {
    if (node.type === "ssh" && isSshConfig(node.config)) {
      const { host, port, username } = resolveSshCredential(node.config);
      const displayHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
      setTmuxDialog({
        nodeId: node.id,
        config: { ...node.config, username },
        request,
        target: `${username}@${displayHost}:${port}`,
      });
    }
  };

  const handleAction = (type: string, node: SessionNode) => {
    if (type === 'tmux-list' && node.type === "ssh" && isSshConfig(node.config)) {
      void runTmuxAction(node.id, node.config, { type: "list" });
      return;
    }
    if (type === 'tmux-create') {
      openTmuxDialog(node, { type: "create" });
      return;
    }
    if (type === 'connect') {
      if (node.type === "workspace-template") {
        const template = node.config as WorkspaceTemplateDefinition | undefined;
        if (!template) {
          toast.error(t("工作区数据不完整，无法完成操作。"));
          return;
        }
        try {
          const result = launchWorkspaceTemplate(node.name, template);
          if (result.missingCredentialSessionTitles.length > 0) {
            toast.info(t("{count} 个远程会话的凭据不可用，连接可能失败。", {
              count: result.missingCredentialSessionTitles.length,
            }));
          } else {
            toast.success(t("已创建工作区。"));
          }
        } catch (error) {
          logger.error("FE/session/workspace-template", "Failed to launch workspace template", { error });
          toast.error(t("工作区操作失败。"));
        }
        return;
      }

      const targetNodes = selectedNodeIds.length > 1 && selectedNodeIdSet.has(node.id)
        ? sortedNodes.filter((candidate) => selectedNodeIdSet.has(candidate.id))
        : [node];

      targetNodes
        .map(getSessionDataForNode)
        .filter((sessionData): sessionData is NewTerminalSession => sessionData !== null)
        .forEach(launchWorkspaceWithSession);
    } else if (type === 'duplicate' && node.type !== 'folder') {
      void (async () => {
        try {
          if (hasInlineProfileCredential(node)) await migrateProfileCredentials();
          const currentNodes = useSshProfilesStore.getState().nodes;
          const source = currentNodes.find((candidate) => candidate.id === node.id);
          if (!source) return;
          if (hasInlineProfileCredential(source)) {
            toast.error(t("无法复制会话。"));
            return;
          }

          const siblingNames = new Set(
            currentNodes.filter((candidate) => candidate.parentId === source.parentId).map((candidate) => candidate.name),
          );
          let duplicateName = t("{name} 副本", { name: source.name });
          let index = 2;
          while (siblingNames.has(duplicateName)) {
            duplicateName = t("{name} 副本 {index}", { name: source.name, index });
            index += 1;
          }
          duplicateProfile(source.id, duplicateName);
        } catch (error) {
          logger.error("FE/session/duplicate-profile", "Failed to duplicate session", { error });
          toast.error(t("无法复制会话。"));
        }
      })();
    } else if (type === 'new-connection') { setEditNode(null); openDialog('newConnection', node); }
    else if (type === 'new-folder') { setEditNode(null); openDialog('folder', node); }
    else if (type === 'edit') { 
      setEditNode(node); 
      if (node.type === 'folder') openDialog('folder', node);
      else if (node.type === 'workspace-template') openDialog('folder', node);
      else if (node.type === 'local') openDialog('local', node);
      else if (node.type === 'ssh') openDialog('ssh', node);
      else if (node.type === 'rdp') openDialog('rdp', node);
      else if (node.type === 'serial') openDialog('serial', node);
      else if (node.type === 'telnet') openDialog('telnet', node);
      else openDialog('vnc', node);
    } else if (type === 'delete') {
      const targetIds = selectedNodeIdSet.has(node.id) ? selectedNodeIds : [node.id];
      setPendingDeleteNodeIds(targetIds);
      setTargetNode(node);
      dialog.open('delete', node.id);
    }
    else if (type === 'sftp-upload' && node.type === 'ssh') { setSftpNode(node); dialog.open('sftp', node.id); }
    else if (type === 'sftp-download' && node.type === 'ssh') { setSftpNode(node); dialog.open('sftp-download', node.id); }
  };





  return (
    <div className="module-shell">
      <ModuleSearchHeader
        title={t("会话")}
        icon={Folder}
        searchLabel={t("搜索会话")}
        query={searchQuery}
        onQueryChange={handleSearchChange}
        className="group"
      >
        <HoverTooltip content={t("快速连接")}>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("快速连接")}
            onClick={() => { setInitialQuickConnectType(null); dialog.open("quickConnect"); }}
          >
            <Zap className="h-4 w-4" />
          </Button>
        </HoverTooltip>
      </ModuleSearchHeader>
      
      <div className="relative min-h-0 flex-1">
        <div ref={setScrollViewport} className="h-full overflow-y-auto px-3 pt-1.5 pb-3">
          <DndContext
            sensors={sensors}
            collisionDetection={pointerFirstCollisionDetection}
            onDragStart={(e) => {
              const activatorEvent = e.activatorEvent;
              pointerYRef.current = "clientY" in activatorEvent
                ? (activatorEvent as PointerEvent).clientY
                : null;
              updateDragState(e.active, null, null);
            }}
            onDragMove={handleDragMove}
            onDragOver={handleDragMove}
            onDragEnd={(e) => {
              const drop = getDragDestination(e);
              if (drop) {
                const { source, destination, overId, position } = drop;
                if (source && destination && position !== 'inside') {
                  moveCachedSshTmuxSession(source.target, source.name, destination.name, position);
                } else if (!source && !destination) {
                  moveNode(e.active.id as string, overId, position);
                }
              }
              updateDragState(null, null, null);
            }}
            onDragCancel={() => updateDragState(null, null, null)}
          >
            <div className="flex flex-col gap-0.5">
              {sortedNodes.map((fn) => (
                <DraggableDroppableRow
                  key={fn.id}
                  node={fn}
                  depth={fn.depth}
                  onAction={handleAction}
                  onConnectTmux={connectTmuxSession}
                  onDeleteTmux={(node, name) => openTmuxDialog(node, { type: "delete", name })}
                  tmuxBusy={tmuxBusyNodeId !== null}
                  tmuxLoading={tmuxBusyNodeId === fn.id}
                  onSelect={handleSelectNode}
                  onToggleFolder={handleFolderToggle}
                  overId={dragState.overId}
                  dropPos={dragState.dropPos}
                  isSelected={selectedNodeIdSet.has(fn.id)}
                  isBulkSelected={selectedNodeIds.length > 1 && selectedNodeIdSet.has(fn.id)}
                />
              ))}
            </div>

            <DragOverlay dropAnimation={null} style={{ pointerEvents: 'none' }}>
              {dragState.tmuxName ? (
                <div className={cn("session-row flex items-center gap-2 rounded-md px-2 py-1 text-sm leading-5", sessionDragOverlayClass)}>
                  <TmuxSessionLabel name={dragState.tmuxName} />
                </div>
              ) : activeDragNode ? (
                <NodeRowContent isOverlay node={activeDragNode} depth={0} />
              ) : null}
            </DragOverlay>
          </DndContext>
        </div>
        <ScrollEdgeHints viewport={scrollViewport} />
      </div>

      {tmuxDialog && (
        <SshTmuxSessionDialog
          request={tmuxDialog.request}
          target={tmuxDialog.target}
          onClose={() => setTmuxDialog(null)}
          onConfirm={(action) => {
            setTmuxDialog(null);
            void runTmuxAction(tmuxDialog.nodeId, tmuxDialog.config, action);
          }}
        />
      )}

      {/* 快速连接弹窗 */}
      <QuickConnectDialog
        open={dialog.isOpen('quickConnect')}
        onOpenChange={() => { setInitialQuickConnectType(null); dialog.close(); }}
        initialType={initialQuickConnectType as any ?? undefined}
        onConnect={launchWorkspaceWithSession}
      />

      {/* 新建连接统一弹窗 */}
      <NewConnectionDialog
        open={dialog.isOpen('newConnection')}
        onOpenChange={() => dialog.close()}
        onSave={(type, cfg) => {
          const parentId = targetNode?.id ?? "root-folder";
          if (type === "ssh" || type === "rdp" || type === "vnc") {
            void saveRemoteProfile(type, cfg as SSHConfig | RDPConfig | VNCConfig, parentId, null);
            return;
          }
          addProfile(type, cfg, parentId);
          dialog.close();
        }}
      />

      {/* 文件夹弹窗 */}
      <Dialog open={dialog.isOpen('folder')} onOpenChange={() => dialog.close()}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editNode ? t("重命名") : t("新建文件夹")}</DialogTitle></DialogHeader>
          <Input 
            value={tempName} 
            onChange={(e) => setTempName(e.target.value)} 
            placeholder={t("请输入名称")}
            autoFocus 
            onKeyDown={e => e.key === 'Enter' && (editNode ? updateNode(editNode.id, { name: tempName }) : targetNode && addFolder(tempName, targetNode.id), dialog.close(), setTempName(""))}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => dialog.close()}>{t("取消")}</Button>
            <Button onClick={() => {
              if (editNode) updateNode(editNode.id, { name: tempName });
              else if (targetNode) addFolder(tempName, targetNode.id);
              dialog.close(); setTempName("");
            }}>{t("确定")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 本地终端弹窗 */}
      <Dialog open={dialog.isOpen('local')} onOpenChange={() => dialog.close()}>
        <DialogContent className="sm:max-w-165">
          <DialogHeader>
            <DialogTitle>{t("本地终端")}</DialogTitle>
          </DialogHeader>
          <LocalForm
            initialConfig={editNode?.type === "local" ? editNode.config as LocalConfig : undefined}
            submitLabel="保存"
            onSubmit={(cfg) => {
              if (editNode) {
                updateNode(editNode.id, {
                  config: cfg,
                  name: cfg.nickname || cfg.shell?.split(/[/\\]/).pop()?.replace(/\.exe$/i, "") || t("本地终端"),
                });
              } else if (targetNode) {
                addProfile("local", cfg, targetNode.id);
              }
              dialog.close();
            }}
          />
        </DialogContent>
      </Dialog>

      <Dialog open={dialog.isOpen('ssh')} onOpenChange={() => dialog.close()}>
        <DialogContent className="sm:max-w-165">
          <DialogHeader>
            <DialogTitle>{t("编辑 SSH 配置")}</DialogTitle>
          </DialogHeader>
          {editNode?.type === "ssh" && (
            <SshForm
              key={editNode.id}
              initialConfig={editNode.config as SSHConfig}
              submitLabel="保存修改"
              onCancel={dialog.close}
              onSubmit={(cfg) => {
                void saveRemoteProfile("ssh", cfg, null, editNode);
                dialog.close();
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* RDP 弹窗 */}
      <RdpConnectDialog 
        open={dialog.isOpen('rdp')} 
        onOpenChange={() => dialog.close()} 
        initialConfig={editNode?.type === "rdp" ? editNode.config as RDPConfig : undefined} 
        onSave={(cfg) => {
          void saveRemoteProfile("rdp", cfg, targetNode?.id ?? null, editNode);
        }} 
      />

      {/* VNC 弹窗 */}
      <VncConnectDialog 
        open={dialog.isOpen('vnc')} 
        onOpenChange={() => dialog.close()} 
        initialConfig={editNode?.type === "vnc" ? editNode.config as VNCConfig : undefined} 
        onSave={(cfg) => {
          void saveRemoteProfile("vnc", cfg, targetNode?.id ?? null, editNode);
        }} 
      />

      {/* 串口 弹窗 */}
      <SerialConnectDialog 
        open={dialog.isOpen('serial')} 
        onOpenChange={() => dialog.close()} 
        initialConfig={editNode?.type === "serial" ? editNode.config as SerialConfig : undefined} 
        onSave={(cfg) => {
          if (editNode) updateNode(editNode.id, { config: cfg, name: cfg.nickname || cfg.port });
          else if (targetNode) addProfile("serial", cfg, targetNode.id);
          dialog.close();
        }} 
      />

      {/* Telnet 弹窗 */}
      <TelnetConnectDialog 
        open={dialog.isOpen('telnet')} 
        onOpenChange={() => dialog.close()} 
        initialConfig={editNode?.type === "telnet" ? editNode.config as TelnetConfig : undefined} 
        onSave={(cfg) => {
          if (editNode) updateNode(editNode.id, { config: cfg, name: cfg.nickname || cfg.host });
          else if (targetNode) addProfile("telnet", cfg, targetNode.id);
          dialog.close();
        }} 
      />

      {/* SFTP 上传弹窗 */}
      <SftpUploadDialog
        open={dialog.isOpen('sftp')}
        onOpenChange={() => dialog.close()}
        targetNode={sftpNode}
      />
      <SftpDownloadDialog
        open={dialog.isOpen('sftp-download')}
        onOpenChange={() => dialog.close()}
        targetNode={sftpNode}
      />

      {/* 删除确认弹窗 */}
      <AlertDialog
        open={dialog.isOpen('delete')}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDeleteNodeIds([]);
            dialog.close();
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("确认删除 “{name}”？", { name: deleteTargetName })}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => {
              if (deleteTargetNodes.length > 0) {
                removeNodes(deleteTargetNodes.map((node) => node.id));
                setSelectedNodeIds([]);
                setSelectionAnchorId(null);
              }
              setPendingDeleteNodeIds([]);
              dialog.close(); 
            }}>
              {t("删除")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
