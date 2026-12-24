import { HoverTooltip } from "@/components/ui/tooltip";
import { useState, useMemo, useEffect, useRef, type MouseEvent } from "react";
import {
  DndContext,
  closestCenter,
  pointerWithin,
  PointerSensor,
  useSensor,
  useSensors,
  type Active,
  type CollisionDetection,
  type DataRef,
  type DragMoveEvent,
} from "@dnd-kit/core";
import { Folder, Zap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { SortPreview } from "@/components/ui/SortableList";
import { ScrollEdgeHints } from "@/components/ui/scroll-edge-hints";
import { Input } from "@/components/ui/input";
import { providerLabel, type BackgroundProvider } from "@/lib/ssh-background";
import { moveAgentSession } from "@/store/ssh-agent-sessions";
import { cn } from "@/lib/utils";
import { IS_MOBILE, IS_SSH_BACKGROUND_MODE_SUPPORTED, isMobileConnectionType } from "@/lib/platform";
import { useSshProfilesStore, type SessionNode } from "@/store/ssh-profiles";
import { resolveSshCredential, secureConnectionConfig } from "@/store/credentials";
import { cachedTmuxCreatedAt, getSshTmuxTargetKey, moveCachedSshTmuxSession, useSshTmuxSessionsStore } from "@/store/ssh-tmux-sessions";
import { useI18n } from "@/i18n";
import { useTabsStore } from "@/store/tabs";
import { usePanesStore } from "@/store/panes";
import { SshTmuxSessionDialog, type SshTmuxDialogRequest } from "@/components/dialogs/SshTmuxSessionDialog";
import { RdpConnectDialog } from "@/components/dialogs/RdpConnectDialog";
import { VncConnectDialog } from "@/components/dialogs/VncConnectDialog";
import { SerialConnectDialog } from "@/components/dialogs/SerialConnectDialog";
import { TelnetConnectDialog } from "@/components/dialogs/TelnetConnectDialog";
import { NewConnectionDialog } from "@/components/dialogs/NewConnectionDialog";
import { QuickConnectDialog } from "@/components/dialogs/QuickConnectDialog";
import { LocalForm, SshForm } from "@/components/dialogs/connection-forms";
import { ConnectionDialogContent } from "@/components/dialogs/connection-dialog-layout";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

import type { RDPConfig, SSHConfig, VNCConfig, SerialConfig, TelnetConfig, LocalConfig } from "@/types/terminal";

import { useDialogState } from "@/hooks/useDialogState";
import { resolveRdpBackend } from "@/lib/rdp-backend";
import { useSettingsStore } from "@/store/settings";
import { logger } from "@/lib/logger";
import { getSessionCredentialId, launchWorkspaceTemplate } from "@/lib/workspace-template";
import { launchWorkspaceWithSession, type NewTerminalSession } from "@/lib/session-launch";
import { hasInlineProfileCredential, migrateProfileCredentials } from "@/services/credentialProfileMigration";
import { getSshRouteKey } from "@/services/connection/sshLogin";
import { findOpenBackgroundSession, getSshTmuxErrorPresentation, manageBackgroundSessions, type SshTmuxSessionAction } from "@/services/connection/sshTmuxSessions";
import type { WorkspaceTemplateDefinition } from "@/types/workspace-template";
import { toast } from "@/components/ui/toast";
import { ModuleSearchHeader } from "./ModuleSearchHeader";
import { useSftpPanelStore } from "@/store/sftp-panel";
import {
  DraggableDroppableRow, NodeRowContent, BackgroundSessionLabel, isSshConfig,
  useBackgroundChildren, type DropPosition, type BackgroundTreeItem,
} from "./SessionTreeRow";

// 后台会话子项没有配置节点 ID，不能进入普通节点的多选或范围选择。
type NodeSelection = { kind: "nodes"; ids: string[]; anchorId: string | null };
type TreeSelection = NodeSelection | { kind: "background"; item: BackgroundTreeItem };
const emptySelection: NodeSelection = { kind: "nodes", ids: [], anchorId: null };

function getBackgroundDragItem(data: DataRef): BackgroundTreeItem | undefined {
  return data.current?.backgroundSession;
}

function canDropSession(source?: BackgroundTreeItem, destination?: BackgroundTreeItem): boolean {
  if (!source || !destination) return !source && !destination;
  return source.profileId === destination.profileId && source.target === destination.target && source.provider === destination.provider;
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
  const source = getBackgroundDragItem(args.active.data);
  const droppableContainers = args.droppableContainers.filter(({ data }) => canDropSession(source, getBackgroundDragItem(data)));
  const scopedArgs = { ...args, droppableContainers };
  const pointerCollisions = pointerWithin(scopedArgs);
  return source || pointerCollisions.length > 0 ? pointerCollisions : closestCenter(scopedArgs);
};

function getSortedFlattenedNodes(nodes: SessionNode[]): (SessionNode & { depth: number })[] {
  const children = new Map<string | null, SessionNode[]>();
  for (const node of nodes) {
    const siblings = children.get(node.parentId);
    if (siblings) siblings.push(node);
    else children.set(node.parentId, [node]);
  }
  const visible: (SessionNode & { depth: number })[] = [];
  const visited = new Set<string>();
  function visit(parentId: string | null, depth: number) {
    const group = children.get(parentId);
    if (!group) return;
    for (const node of group.sort((a, b) => a.order - b.order)) {
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      visible.push({ ...node, depth });
      if (node.type === "folder" && node.isExpanded) visit(node.id, depth + 1);
    }
  }
  visit(null, 0);
  return visible;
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

export function SessionModule({ onBackgroundSessionOpen }: { onBackgroundSessionOpen?: () => void }) {
  const [scrollViewport, setScrollViewport] = useState<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [collapsedSearchFolderIds, setCollapsedSearchFolderIds] = useState(() => new Set<string>());
  const normalizedSearchQuery = searchQuery.trim().toLowerCase();
  const { locale, t } = useI18n();
  const nodes = useSshProfilesStore((state) => state.nodes);
  const { addFolder, addProfile, duplicateProfile, removeNodes, updateNode, toggleFolder, moveNode, ensureRoot, syncRootFolderName } = useSshProfilesStore.getState();
  const [backgroundDialog, setBackgroundDialog] = useState<{
    nodeId: string;
    config: SSHConfig;
    request: SshTmuxDialogRequest;
    targetKey: string;
    target: string;
  } | null>(null);
  const [backgroundBusyNodeId, setBackgroundBusyNodeId] = useState<string | null>(null);
  const backgroundOperation = useRef<AbortController | null>(null);

  useEffect(() => () => backgroundOperation.current?.abort(), []);

  // 拖拽状态
  const [dragState, setDragState] = useState<{
    activeId: string | null;
    background?: BackgroundTreeItem;
    overId: string | null;
    dropPos: DropPosition | null;
  }>({ activeId: null, overId: null, dropPos: null });
  const pointerYRef = useRef<number | null>(null);

  // 弹窗状态管理
  const dialog = useDialogState();
  const [tempName, setTempName] = useState("");
  const [targetNode, setTargetNode] = useState<SessionNode | null>(null);
  const [editNode, setEditNode] = useState<SessionNode | null>(null);
  const [selection, setSelection] = useState<TreeSelection>(emptySelection);
  const { ids: selectedNodeIds, anchorId: selectionAnchorId } = selection.kind === "nodes" ? selection : emptySelection;
  const selectedBackground = selection.kind === "background" ? selection.item : null;
  const hasSelection = selectedBackground !== null || selectedNodeIds.length > 0;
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
  const openSftpPanel = useSftpPanelStore((state) => state.openPanel);
  const [initialQuickConnectType, setInitialQuickConnectType] = useState<string | null>(null);

  useEffect(() => { 
    ensureRoot(); 
    syncRootFolderName();
  }, [ensureRoot, syncRootFolderName, locale]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const sortedNodes = useMemo(() => {
    const flattened = getFilteredFlattenedNodes(nodes, normalizedSearchQuery, collapsedSearchFolderIds);
    return IS_MOBILE
      ? flattened.filter((node) => node.type === "folder" || isMobileConnectionType(node.type))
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

  const dragNodeId = dragState.background?.profileId ?? dragState.activeId;
  const activeDragNode = dragNodeId ? sortedNodes.find((node) => node.id === dragNodeId) : undefined;

  useEffect(() => {
    const existingIds = new Set(nodes.map((node) => node.id));
    setSelection((prev) => {
      if (prev.kind === "background") return prev;
      const ids = prev.ids.filter((id) => existingIds.has(id));
      const anchorId = prev.anchorId && existingIds.has(prev.anchorId) ? prev.anchorId : null;
      return ids.length === prev.ids.length && anchorId === prev.anchorId ? prev : { kind: "nodes", ids, anchorId };
    });
  }, [nodes]);

  const backgroundProfile = selectedBackground ? nodes.find((node) => node.id === selectedBackground.profileId) : undefined;
  const { target, sessions } = useBackgroundChildren(backgroundProfile);
  const lastRename = useSshTmuxSessionsStore((state) => state.lastRename);
  useEffect(() => {
    if (!selectedBackground) return;
    const { provider, name } = selectedBackground;
    const renamed = provider === "tmux" && lastRename?.target === target && lastRename.previous === name;
    const match = target === selectedBackground.target && sessions?.find((item) =>
      item.provider === provider && item.name === (renamed ? lastRename.name : name));
    if (!match) setSelection(emptySelection);
    else if (match.name !== name || match.agentName !== selectedBackground.agentName) {
      setSelection({ kind: "background", item: { ...selectedBackground, ...match } });
    }
  }, [selectedBackground, target, sessions, lastRename]);

  useEffect(() => {
    if (!hasSelection) return;

    const clearSelection = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-session-node-row]")) return;
      if (target.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [data-radix-popper-content-wrapper]')) return;

      setSelection(emptySelection);
    };

    document.addEventListener("pointerdown", clearSelection);
    return () => document.removeEventListener("pointerdown", clearSelection);
  }, [hasSelection]);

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
    const background = active ? getBackgroundDragItem(active.data) : undefined;
    setDragState((prev) => {
      if (prev.activeId === activeId && prev.overId === overId && prev.dropPos === dropPos) {
        return prev;
      }
      return { activeId, background, overId, dropPos };
    });
  };

  const getDragDestination = ({ active, over }: Pick<DragMoveEvent, "active" | "over">) => {
    if (!over || active.id === over.id) return null;
    const source = getBackgroundDragItem(active.data);
    const destination = getBackgroundDragItem(over.data);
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
      setSelection(emptySelection);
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
        setSelection({ kind: "nodes", ids: visibleSelectableIds.slice(start, end + 1), anchorId: selectionAnchorId });
        return;
      }
    }

    if (event.ctrlKey || event.metaKey) {
      const ids = selectedNodeIdSet.has(node.id)
        ? selectedNodeIds.filter((id) => id !== node.id)
        : [...selectedNodeIds, node.id];
      setSelection({ kind: "nodes", ids, anchorId: node.id });
      return;
    }

    if (event.type === "contextmenu" && selectedNodeIdSet.has(node.id)) {
      return;
    }

    setSelection({ kind: "nodes", ids: [node.id], anchorId: node.id });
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

  const connectBackgroundSession = (node: SessionNode, target: string, name: string, provider: BackgroundProvider, agentName?: string | null) => {
    const sessionData = getSessionDataForNode(node);
    if (!sessionData || sessionData.type !== "ssh") return;

    const tabs = useTabsStore.getState();
    const panes = usePanesStore.getState();
    if (!isSshConfig(node.config)) return;
    const route = getSshRouteKey(node.config.proxyId);
    if (route === null || target !== getSshTmuxTargetKey(resolveSshCredential(node.config), route)) {
      toast.error(t("SSH 代理路径已变化，请重新打开连接。"));
      return;
    }
    const existing = findOpenBackgroundSession(target, name, provider);

    if (existing) {
      for (const tab of tabs.tabs) {
        const pane = panes.getAllLeaves(tab.id).find((leaf) => leaf.sessionId === existing.id);
        if (!pane) continue;
        tabs.setActiveTabId(tab.id);
        panes.focusPane(pane.id);
        onBackgroundSessionOpen?.();
        requestAnimationFrame(() => window.dispatchEvent(new Event("lazy-term-focus")));
        return;
      }
    }

    launchWorkspaceWithSession({
      ...sessionData,
      sshBackgroundModeEnabled: IS_SSH_BACKGROUND_MODE_SUPPORTED,
      ...(provider === "agent" ? { sshAgent: { id: name, target, name: agentName } } : {
        sshTmuxPersistenceEnabled: true,
        sshTmuxSessionName: name,
        sshTmuxAttachOnly: true,
        sshTmuxRoute: route,
      }),
    });
    onBackgroundSessionOpen?.();
  };

  const runBackgroundAction = async (nodeId: string, config: SSHConfig, action: SshTmuxSessionAction, targetKey?: string) => {
    if (backgroundOperation.current) return;
    const operation = new AbortController();
    backgroundOperation.current = operation;
    setBackgroundBusyNodeId(nodeId);
    try {
      const result = await manageBackgroundSessions(config, action, operation.signal, targetKey);
      if (!result || operation.signal.aborted) return;
      if (action.type === "list") {
        const count = (result.capability?.sessions.length ?? 0) + (result.agentSessions?.length ?? 0);
        if (result.failedProvider) {
          toast.info(t("已获取 {count} 个后台会话，无法读取 {provider} 的列表。", {
            count, provider: providerLabel(result.failedProvider),
          }));
        } else if (result.capability?.available || result.agentSessions) {
          toast.success(t("已获取 {count} 个后台会话。", { count }));
        } else {
          toast.info(IS_SSH_BACKGROUND_MODE_SUPPORTED
            ? t("未检测到 tmux 或 LazyTerm Agent。可在 SSH 标签的后台模式中安装 Agent。")
            : t("远端未安装 tmux。"));
        }
      } else if (action.type === "create") {
        toast.success(t("已创建后台会话 {name}。", { name: action.name || result.createdId || "—" }));
      } else if (action.type === "rename") {
        toast.success(t("后台会话已重命名为 {name}。", { name: action.newName }));
      } else if (action.type === "delete") {
        toast.success(t("已结束后台会话 {name}。", { name: action.agentName || action.name }));
      }
    } catch (error) {
      if (operation.signal.aborted) return;
      const { summary, technicalDetails } = getSshTmuxErrorPresentation(action.type, error);
      toast.error(summary, technicalDetails);
    } finally {
      backgroundOperation.current = null;
      if (!operation.signal.aborted) setBackgroundBusyNodeId(null);
    }
  };

  const openBackgroundDialog = (node: SessionNode, request: SshTmuxDialogRequest, targetKey?: string) => {
    if (node.type === "ssh" && isSshConfig(node.config)) {
      const { host, port, username } = resolveSshCredential(node.config);
      const displayHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
      setBackgroundDialog({
        nodeId: node.id,
        config: { ...node.config, username },
        targetKey: targetKey ?? getSshTmuxTargetKey({ host, port, username }, getSshRouteKey(node.config.proxyId)),
        request,
        target: `${username}@${displayHost}:${port}`,
      });
    }
  };

  const handleAction = (type: string, node: SessionNode) => {
    if (type === 'background-list' && node.type === "ssh" && isSshConfig(node.config)) {
      void runBackgroundAction(node.id, node.config, { type: "list" });
      return;
    }
    if (type === 'background-create') {
      openBackgroundDialog(node, { type: "create" });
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
        .forEach((session, index) => launchWorkspaceWithSession(session, index === 0));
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
    else if (type === 'sftp-upload' && node.type === 'ssh') { openSftpPanel({ targetNode: node, mode: 'upload' }); }
    else if (type === 'sftp-download' && node.type === 'ssh') { openSftpPanel({ targetNode: node, mode: 'download' }); }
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
        <div ref={setScrollViewport} className={cn("h-full overflow-y-auto px-3 pt-1.5 pb-3", !IS_MOBILE && "flex flex-col")}>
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
                  const move = source.provider === "agent" ? moveAgentSession : moveCachedSshTmuxSession;
                  move(source.target, source.name, destination.name, position);
                } else if (!source && !destination) {
                  moveNode(e.active.id as string, overId, position);
                }
              }
              updateDragState(null, null, null);
            }}
            onDragCancel={() => updateDragState(null, null, null)}
          >
            <div className="flex shrink-0 flex-col gap-0.5">
              {sortedNodes.map((fn) => (
                <DraggableDroppableRow
                  key={fn.id}
                  node={fn}
                  depth={fn.depth}
                  onAction={handleAction}
                  selectedBackground={selectedBackground}
                  onSelectBackground={(item) => setSelection({ kind: "background", item })}
                  onConnectBackground={connectBackgroundSession}
                  onManageBackground={(type, node, item, target) => openBackgroundDialog(node,
                    type === "rename"
                      ? { type, ...item, createdAt: item.provider === "tmux" ? cachedTmuxCreatedAt(target, item.name) : undefined }
                      : { type, ...item }, target)}
                  backgroundBusy={backgroundBusyNodeId !== null}
                  backgroundLoading={backgroundBusyNodeId === fn.id}
                  onSelect={handleSelectNode}
                  onToggleFolder={handleFolderToggle}
                  overId={dragState.overId}
                  dropPos={dragState.dropPos}
                  isSelected={selectedNodeIdSet.has(fn.id)}
                  isBulkSelected={selectedNodeIds.length > 1 && selectedNodeIdSet.has(fn.id)}
                />
              ))}
            </div>

            <SortPreview offsetPointer>
              {activeDragNode && (dragState.background ? (
                <div
                  className={cn("session-row flex h-full items-center gap-2 pr-6 leading-5", IS_MOBILE ? "pr-11 text-sm" : "text-ui")}
                  style={{ paddingLeft: (activeDragNode.depth + 1) * 14 + 24 }}
                >
                  <BackgroundSessionLabel {...dragState.background} />
                </div>
              ) : (
                <NodeRowContent isOverlay node={activeDragNode} depth={activeDragNode.depth} />
              ))}
            </SortPreview>
          </DndContext>
        </div>
        <ScrollEdgeHints viewport={scrollViewport} />
      </div>

      {backgroundDialog && (
        <SshTmuxSessionDialog
          request={backgroundDialog.request}
          target={backgroundDialog.target}
          onClose={() => setBackgroundDialog(null)}
          onConfirm={(action) => {
            setBackgroundDialog(null);
            void runBackgroundAction(backgroundDialog.nodeId, backgroundDialog.config, action, backgroundDialog.targetKey);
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
            <Button variant="outline" onClick={() => dialog.close()}>{t("取消")}</Button>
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
        <ConnectionDialogContent title={t("本地终端")}>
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
        </ConnectionDialogContent>
      </Dialog>

      <Dialog open={dialog.isOpen('ssh')} onOpenChange={() => dialog.close()}>
        <ConnectionDialogContent title={t("编辑 SSH 配置")}>
          {editNode?.type === "ssh" && (
            <SshForm
              key={editNode.id}
              profileId={editNode.id}
              initialConfig={editNode.config as SSHConfig}
              submitLabel="保存修改"
              onSubmit={(cfg) => {
                void saveRemoteProfile("ssh", cfg, null, editNode);
                dialog.close();
              }}
            />
          )}
        </ConnectionDialogContent>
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
                setSelection(emptySelection);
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
