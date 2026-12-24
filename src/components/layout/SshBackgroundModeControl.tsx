import { isValidAgentName } from "@/components/dialogs/AgentSessionNameField";
import { backgroundLabel, getBackgroundSession, type BackgroundProvider } from "@/lib/ssh-background";
import { HoverTooltip } from "@/components/ui/tooltip";
import { useEffect, useRef, useState } from "react";
import { Info, LoaderCircle, Pencil, Radio, RefreshCw, Server, Tag, Trash2, Unplug } from "lucide-react";
import type { MouseEvent } from "react";

import { BackgroundProviderChoices } from "@/components/dialogs/BackgroundProviderChoices";
import { BackgroundRenameDialog, type RenameTarget } from "@/components/dialogs/SshTmuxSessionDialog";
import { TmuxSessionTagsDialog } from "@/components/dialogs/TmuxSessionTagsDialog";
import { AgentInstallControl } from "./AgentInstallControl";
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
import { Button } from "@/components/ui/button";
import { ContextMenuItem, ContextMenuLabel } from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n";
import { IS_MOBILE, IS_SSH_BACKGROUND_MODE_SUPPORTED } from "@/lib/platform";
import { isValidTmuxSessionName, TMUX_SESSION_NAME_MAX_LENGTH } from "@/lib/ssh-tmux";
import { cn } from "@/lib/utils";
import { useTabsStore, type TerminalSession } from "@/store/tabs";
import { useSettingsStore } from "@/store/settings";
import {
  getAgentTagTarget,
  getConnectedBackgroundTagTarget,
  getTmuxSessionTagsKey,
  isConnectedBackgroundSession,
  loadConnectedBackgroundTagTarget,
  useTmuxSessionTagsStore,
  type TmuxSessionTagTarget,
} from "@/store/tmux-session-tags";
import { getErrorMessage } from "@/lib/errorUtils";
import { getSshRouteKey } from "@/services/connection/sshLogin";
import { getSshTmuxErrorPresentation, renameBackgroundSession, type SshTmuxErrorPresentation } from "@/services/connection/sshTmuxSessions";
import type { SshAgentSessionInfo, SshTmuxSessionInfo } from "@/types/terminal";

const NEW_TMUX_SESSION = null;

type BackgroundCheckState =
  | { status: "checking" }
  | { status: "available"; version?: string | null; bundledVersion?: string; sessions: (SshTmuxSessionInfo | SshAgentSessionInfo)[] }
  | { status: "unavailable" }
  | { status: "failed"; error: string };

function isSameSshTarget(left: TerminalSession, right: TerminalSession): boolean {
  const leftTarget = left.connector?.getTmuxTargetKey?.();
  const rightTarget = right.connector?.getTmuxTargetKey?.();
  if (leftTarget && rightTarget) return leftTarget === rightTarget;

  const leftConfig = left.config?.sshConfig;
  const rightConfig = right.config?.sshConfig;
  if (!leftConfig || !rightConfig) return false;

  return leftConfig.host.trim().toLowerCase() === rightConfig.host.trim().toLowerCase()
    && leftConfig.proxyId === rightConfig.proxyId
    && left.connector?.getSshRouteKey?.() === right.connector?.getSshRouteKey?.()
    && leftConfig.port === rightConfig.port
    && leftConfig.username === rightConfig.username;
}

function isTmuxSessionUsedByAnotherTab(
  currentSession: TerminalSession,
  sessions: TerminalSession[],
  tmuxSessionName: string,
): boolean {
  return sessions.some((candidate) =>
    candidate.id !== currentSession.id
    && candidate.type === "ssh"
    && isSameSshTarget(currentSession, candidate)
    && candidate.sshTmuxSessionName === tmuxSessionName
    && (
      candidate.sshTmuxPersistenceEnabled === true
      || candidate.sshTmuxPersistenceActive === true
    )
  );
}

function formatTmuxTimestamp(timestamp: number, locale: string): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > 8.64e12) return "—";
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(timestamp * 1000));
}

interface SshBackgroundModeMenuItemProps {
  sessionId: string;
  onRequestEnable: (sessionId: string) => void;
  onRequestEndTmux: (sessionId: string) => void;
  onRequestEditTags: (sessionId: string) => void;
}

export function SshBackgroundModeMenuItem({
  sessionId,
  onRequestEnable,
  onRequestEndTmux,
  onRequestEditTags,
}: SshBackgroundModeMenuItemProps) {
  const { t } = useI18n();
  const session = useTabsStore((state) =>
    state.sessions.find((candidate) => candidate.id === sessionId)
  );
  const updateSession = useTabsStore((state) => state.updateSession);
  const connector = session?.type === "ssh" && session.connector?.protocol === "ssh"
    ? session.connector
    : null;
  const enabled = session?.sshBackgroundModeEnabled === true;
  const connected = connector?.isConnected === true;
  const activeAgent = connector?.getActiveAgentId?.();

  if (!IS_SSH_BACKGROUND_MODE_SUPPORTED || !session || !connector) {
    return null;
  }

  const requestToggle = () => {
    if (enabled) {
      connector.setBackgroundMode?.(false);
      connector.setTmuxPersistenceEnabled?.(false);
      updateSession(session.id, {
        sshBackgroundModeEnabled: false,
        sshTmuxPersistenceEnabled: false,
        sshAgent: undefined,
      });
      return;
    }
    if (connected) {
      onRequestEnable(session.id);
    }
  };

  const background = getBackgroundSession(session);
  const label = enabled
    ? background?.active ? t("关闭后台模式（保留后台会话）") : t("关闭此会话的后台模式")
    : t("开启此会话的后台模式");

  return (
    <>
      <ContextMenuItem
        className="py-1 text-xs"
        disabled={!enabled && !connected}
        onSelect={requestToggle}
      >
        <Radio className={enabled ? "mr-2 h-3.5 w-3.5 text-success" : "mr-2 h-3.5 w-3.5"} />
        {label}
      </ContextMenuItem>
      {background?.active && (
        <>
          <ContextMenuLabel className="flex max-w-72 items-center gap-2 py-1 text-xs font-normal text-muted-foreground">
            <Server className="h-3.5 w-3.5 shrink-0" />
            <HoverTooltip content={backgroundLabel(background)}>
              <span className="truncate font-mono text-foreground">{backgroundLabel(background)}</span>
            </HoverTooltip>
          </ContextMenuLabel>
          {!enabled && (
            <ContextMenuLabel className="max-w-72 py-1 text-xs font-normal text-muted-foreground">
              {t("后台模式已关闭，当前终端仍在后台会话中，远端任务继续运行。")}
            </ContextMenuLabel>
          )}
        </>
      )}
      {activeAgent && (
        <ContextMenuItem className="py-1 text-xs" onSelect={() => connector.detachAgent?.()}>
          <Unplug className="mr-2 h-3.5 w-3.5" />
          {t("分离后台会话（保留远端任务）")}
        </ContextMenuItem>
      )}
      {background?.active && (
        <>
          {(activeAgent || (session.sshTmuxSessionName && connector.checkTmuxCapability)) && (
            <ContextMenuItem
              className="py-1 text-xs"
              disabled={!connected}
              onSelect={() => onRequestEditTags(session.id)}
            >
              <Tag className="mr-2 h-3.5 w-3.5" />
              {t("编辑后台会话标签")}
            </ContextMenuItem>
          )}
          <ContextMenuItem
            variant="destructive" className="py-1 text-xs"
            disabled={!connected}
            onSelect={() => onRequestEndTmux(session.id)}
          >
            <Trash2 className="mr-2 h-3.5 w-3.5" />
            {t("结束远端后台会话…")}
          </ContextMenuItem>
        </>
      )}
    </>
  );
}

interface SshBackgroundModeDialogProps {
  sessionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SshBackgroundModeDialog({
  sessionId,
  open,
  onOpenChange,
}: SshBackgroundModeDialogProps) {
  const { locale, t } = useI18n();
  const detachOtherClients = useSettingsStore((state) => state.sshTmuxDetachOtherClients);
  const sessions = useTabsStore((state) => state.sessions);
  const updateSession = useTabsStore((state) => state.updateSession);
  const reconnectSession = useTabsStore((state) => state.reconnectSession);
  const tagsBySession = useTmuxSessionTagsStore((state) => state.tagsBySession);
  const [check, setCheck] = useState<BackgroundCheckState>({ status: "checking" });
  const [provider, setProvider] = useState<BackgroundProvider>();
  const [revision, setRevision] = useState(0);
  const [newAgentName, setNewAgentName] = useState("");
  const [agentChoice, setAgentChoice] = useState("new");
  const [tmuxChoice, setTmuxChoice] = useState<string | null>(NEW_TMUX_SESSION);
  const [newTmuxSessionName, setNewTmuxSessionName] = useState("");
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);
  const [tagTarget, setTagTarget] = useState<TmuxSessionTagTarget | null>(null);
  const checkSequence = useRef(0);

  const session = sessionId
    ? sessions.find((candidate) => candidate.id === sessionId)
    : undefined;
  const connector = session?.type === "ssh" && session.connector?.protocol === "ssh"
    ? session.connector
    : null;
  const tmuxActive = session?.sshTmuxPersistenceActive === true;
  const mode = connector?.listAgentSessions ? provider ?? "agent" : "tmux";
  const agentSelected = mode === "agent";
  const activeAgent = connector?.getActiveAgentId?.();
  const agentBusy = (id: string, candidates: TerminalSession[]) => id !== "new" && !!session
    && candidates.some((s) => s.id !== session.id && isSameSshTarget(session, s)
      && (s.connector?.getActiveAgentId?.() === id || (s.sshAgent?.id === id
        && (s.connectionStatus.retryPending || !["closing", "failed", "disconnected"].includes(s.connectionStatus.phase)))));
  const creating = agentSelected ? agentChoice === "new" : tmuxChoice === NEW_TMUX_SESSION;
  const choice = agentSelected ? agentChoice : tmuxChoice;
  const connected = connector?.isConnected === true;

  useEffect(() => {
    setProvider(undefined);
    setAgentChoice("new");
    setTmuxChoice(NEW_TMUX_SESSION);
    setNewTmuxSessionName("");
    setNewAgentName("");
    setSelectionError(null);
    setTagTarget(null);
    setRenameTarget(null);
  }, [connector, open, sessionId, tmuxActive, activeAgent]);

  useEffect(() => {
    const sequence = ++checkSequence.current;
    setCheck({ status: "checking" });
    setSelectionError(null);
    if (!open || !connector || !connected || tmuxActive || activeAgent) return;

    const load = async () => {
      if (agentSelected && connector.listAgentSessions) {
        const listing = await connector.listAgentSessions();
        if (sequence !== checkSequence.current) return;
        setCheck({ status: "available", ...listing });
        setAgentChoice((previous) => previous === "new" || listing.sessions.some((item) => item.id === previous) ? previous : "");
      } else {
        const capability = await connector.checkTmuxCapability?.();
        if (sequence !== checkSequence.current) return;
        if (!capability?.available) {
          setCheck({ status: "unavailable" });
          return;
        }
        setCheck({ status: "available", version: capability.version, sessions: capability.sessions });
        setTmuxChoice((previous) => previous === NEW_TMUX_SESSION
          || capability.sessions.some((item) => item.name === previous) ? previous : "");
      }
    };
    void load().catch((error: unknown) => {
      if (sequence === checkSequence.current) setCheck({ status: "failed", error: getErrorMessage(error) });
    });
    return () => { ++checkSequence.current; };
  }, [connector, connected, open, sessionId, tmuxActive, activeAgent, agentSelected, revision]);

  if (!IS_SSH_BACKGROUND_MODE_SUPPORTED || !session || !connector) {
    return null;
  }

  const sshConfig = session.config?.sshConfig;
  const background = getBackgroundSession(session);

  const available = check.status === "available" ? check.sessions : null;
  const selected = available?.find((item) => ("id" in item ? item.id : item.name) === choice);
  const useTmux = !tmuxActive && !activeAgent && !agentSelected && check.status === "available";
  const usedByAnotherTab = (name: string) => agentSelected
    ? agentBusy(name, sessions) : isTmuxSessionUsedByAnotherTab(session, sessions, name);
  const canResume = !!selected && !!choice && !usedByAnotherTab(choice)
    && (detachOtherClients || !selected.attachedClients);
  const canSubmit = connected && (background?.active || (!!available && (creating || canResume)));
  const nameLabel = agentSelected ? t("后台会话名称（可选）") : t("后台会话名称（必填）");
  const chooseNew = () => {
    if (agentSelected) setAgentChoice("new");
    else setTmuxChoice(NEW_TMUX_SESSION);
    setSelectionError(null);
  };
  const refresh = () => {
    setCheck({ status: "checking" });
    setRevision((n) => n + 1);
  };

  const renderSession = (item: SshTmuxSessionInfo | SshAgentSessionInfo) => {
    const provider = "id" in item ? "agent" : "tmux";
    const name = "id" in item ? item.id : item.name;
    const agentName = "id" in item ? item.name : undefined;
    const displayName = agentName ? agentName + " · " + name : name;
    const occupied = usedByAnotherTab(name);
    const attachedClientsBlocked = !!item.attachedClients && !detachOtherClients;
    const unavailable = occupied || attachedClientsBlocked;
    const target = connector.getTmuxTargetKey?.();
    const tagKey = "id" in item
      ? target && getAgentTagTarget(target, name).key
      : sshConfig && getTmuxSessionTagsKey(sshConfig, item, connector.getSshRouteKey?.());
    const tags = tagKey ? tagsBySession[tagKey] : undefined;
    const tagSummary = tags?.length ? t("标签：{tags}", { tags: tags.join(" · ") }) : undefined;
    const tagAction = tags?.length ? t("编辑标签") : t("添加标签");
    return (
      <span
        key={name}
        data-selected={choice === name}
        className="selectable-row flex items-center gap-0.5 pr-1"
      >
        <HoverTooltip content={tagSummary}>
          <label className={cn(
            "flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5",
            unavailable ? "cursor-not-allowed opacity-disabled" : "cursor-pointer hover:bg-list-hover",
          )}>
            <input
              type="radio"
              name={`${provider}-session-${session.id}`}
              className="shrink-0 accent-primary"
              checked={choice === name}
              disabled={unavailable}
              onChange={() => {
                if (provider === "agent") setAgentChoice(name);
                else setTmuxChoice(name);
                setSelectionError(null);
              }}
            />
            <span className="min-w-0">
              <span className="selection-label block truncate font-mono text-xs font-medium text-foreground">
                {displayName}
              </span>
              <span className="block text-xs text-muted-foreground">
                {t("上次活动 {time} · {windows} 个窗口 · {clients} 个已附着客户端", {
                  time: formatTmuxTimestamp(
                    item.lastActivityAt || item.createdAt || 0,
                    locale,
                  ),
                  windows: "windows" in item ? item.windows : 1,
                  clients: item.attachedClients ?? "—",
                })}
              </span>
              {occupied && (
                <span className="block text-xs text-warning">
                  {t("此会话已被另一个 LazyTerm 标签页使用")}
                </span>
              )}
              {!occupied && attachedClientsBlocked && (
                <span className="block text-xs text-warning">
                  {t("此会话已有客户端附着，暂不可恢复")}
                </span>
              )}
            </span>
          </label>
        </HoverTooltip>
        {target && sshConfig && (
          <HoverTooltip content={t("重命名后台会话")}>
            <Button type="button" variant="ghost" size="icon-xs"
              className={cn("shrink-0 text-muted-foreground", IS_MOBILE && "size-11")}
              aria-label={`${t("重命名后台会话")} (${displayName})`}
              onClick={() => setRenameTarget({ type: "rename", provider, name, agentName, createdAt: item.createdAt ?? undefined })}>
              <Pencil />
            </Button>
          </HoverTooltip>
        )}
        {tagKey && (
          <HoverTooltip content={tagSummary ? `${tagAction}\n${tagSummary}` : tagAction}>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={cn("shrink-0 text-muted-foreground", IS_MOBILE && "size-11")}
              aria-label={`${tagAction} (${displayName})`}
              onClick={() => setTagTarget({ key: tagKey, provider, name, agentName })}
            >
              <Tag />
            </Button>
          </HoverTooltip>
        )}
      </span>
    );
  };

  const enableForSession = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!connector.isConnected || !canSubmit) return;
    const current = useTabsStore.getState().sessions;
    if (!current.some((s) => s.id === session.id && s.connector === connector)) return;
    if (activeAgent || (!tmuxActive && agentSelected)) {
      const target = connector.getTmuxTargetKey?.();
      const id = activeAgent ?? agentChoice;
      if (!target) return;
      if (sshConfig?.proxyId && connector.getSshRouteKey?.() !== getSshRouteKey(sshConfig.proxyId)) {
        setSelectionError(t("SSH 代理路径已变化，请重新打开连接。"));
        return;
      }
      const name = id === "new" ? newAgentName.trim() || undefined
        : connector.getActiveAgentName?.() ?? selected?.name;
      if (id === "new" && name) {
        if (!isValidAgentName(name)) {
          setSelectionError(t("仅支持英文字母、数字、连字符和下划线，最多 {count} 个字符。", { count: TMUX_SESSION_NAME_MAX_LENGTH }));
          return;
        }
        if (available?.some((item) => item.name === name)) {
          setSelectionError(t("同名后台会话已存在，请恢复已有会话或更换名称。"));
          return;
        }
      }
      if (agentBusy(id, current)) {
        setSelectionError(t("后台会话已被占用，请先在原终端分离。"));
        return;
      }
      updateSession(session.id, {
        sshBackgroundModeEnabled: true,
        sshAgent: { id, target, name },
        sshTmuxPersistenceEnabled: false,
        sshTmuxAttachOnly: false,
      });
      onOpenChange(false);
      if (activeAgent) connector.setBackgroundMode?.(true);
      else reconnectSession(session.id);
      return;
    }
    let tmuxSessionName = session.sshTmuxSessionName ?? session.id;
    if (useTmux) {
      if (sshConfig?.proxyId && connector.getSshRouteKey?.() !== getSshRouteKey(sshConfig.proxyId)) {
        setSelectionError(t("SSH 代理路径已变化，请重新打开连接。"));
        return;
      }
      if (tmuxChoice === NEW_TMUX_SESSION) {
        const normalizedName = newTmuxSessionName.trim();
        if (!isValidTmuxSessionName(normalizedName)) {
          setSelectionError(t("请输入后台会话名称，仅支持英文字母、数字、连字符和下划线（最多 {count} 个字符）。", {
            count: TMUX_SESSION_NAME_MAX_LENGTH,
          }));
          return;
        }

        tmuxSessionName = normalizedName;
        if (check.sessions.some((candidate) => candidate.name === tmuxSessionName)) {
          setSelectionError(t("同名后台会话已存在，请恢复已有会话或更换名称。"));
          return;
        }
      } else {
        tmuxSessionName = tmuxChoice;
      }
      if (isTmuxSessionUsedByAnotherTab(session, current, tmuxSessionName)) {
        setSelectionError(t("所选后台会话已被另一个 LazyTerm 标签页使用，请选择其他会话。"));
        return;
      }
    }

    setSelectionError(null);
    updateSession(session.id, {
      sshBackgroundModeEnabled: true,
      sshAgent: undefined,
      sshTmuxPersistenceEnabled: true,
      sshTmuxSessionName: tmuxSessionName,
      ...(useTmux ? { sshTmuxAttachOnly: false } : {}),
    });
    onOpenChange(false);

    if (useTmux) {
      reconnectSession(session.id);
      return;
    }

    connector.setTmuxSessionName?.(tmuxSessionName);
    connector.setTmuxPersistenceEnabled?.(tmuxActive);
    connector.setBackgroundMode?.(true);
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-xl grid-cols-[minmax(0,1fr)] gap-3">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("SSH 后台模式")}</AlertDialogTitle>
          <AlertDialogDescription>
            {background?.active
              ? t("将沿用当前后台会话，无需重连或新建。")
              : t("确认后会重连。后台会话可在断线后恢复，当前 Shell 和任务不会迁入。")}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="min-w-0 space-y-2 text-sm">
          {background?.active ? (
            <div className="break-all rounded-md bg-muted/50 p-2 font-mono text-xs">{backgroundLabel(background)}</div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <BackgroundProviderChoices
                  name={`background-${session.id}`}
                  value={mode}
                  showAgent={!!connector.listAgentSessions}
                  onChange={(next) => {
                    setCheck({ status: "checking" });
                    setProvider(next);
                    setSelectionError(null);
                  }}
                />
                <span role="status" className="flex min-w-0 flex-auto items-center gap-1.5 break-words text-xs text-muted-foreground">
                  {!connected && t("SSH 连接已断开")}
                  {connected && check.status === "checking" && (
                    <>
                      <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden />
                      {agentSelected ? t("正在读取后台会话…") : t("正在检测 tmux…")}
                    </>
                  )}
                  {connected && check.status === "available" && (
                    <>
                      <span className="size-1.5 shrink-0 rounded-full bg-success" aria-hidden />
                      {agentSelected
                        ? check.version ? t("远端 v{version}", { version: check.version }) : t("版本未知")
                        : check.version || t("可用")}
                    </>
                  )}
                </span>
                {agentSelected && open && connected && (
                  <AgentInstallControl
                    key={connector.getBackendSessionId?.()}
                    connector={connector}
                    remoteVersion={check.status === "available" ? check.version : undefined}
                    bundledVersion={check.status === "available" ? check.bundledVersion : undefined}
                    onInstalled={refresh}
                  />
                )}
                {check.status === "available" && (
                  <HoverTooltip content={t("刷新")}>
                    <Button type="button" size="icon-sm" variant="ghost" className={IS_MOBILE ? "size-11" : undefined} aria-label={t("刷新")} onClick={refresh}>
                      <RefreshCw />
                    </Button>
                  </HoverTooltip>
                )}
              </div>
              {(check.status === "unavailable" || check.status === "failed") && (
                <div className="flex items-center gap-2 rounded-md bg-muted/50 px-2 py-1.5 text-xs">
                  <div role="alert" className="min-w-0 flex-1 break-words">
                    {agentSelected ? t("无法读取后台会话。请检查连接和 Agent 版本，或安装内置 Agent。")
                      : check.status === "unavailable" ? t("当前服务器未检测到 tmux。") : t("无法完成 tmux 检测。")}
                    {!agentSelected && check.status === "failed" && (
                      <p className="max-h-24 select-text overflow-y-auto whitespace-pre-wrap font-mono text-muted-foreground">
                        {check.error}
                      </p>
                    )}
                  </div>
                  <Button size="sm" variant="outline" type="button" disabled={!connected} onClick={refresh}>{t("重试")}</Button>
                </div>
              )}
              {available && (
                <div className="overflow-hidden rounded-lg border text-xs">
                  <div data-selected={creating} className="selectable-row flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1.5">
                    <label className={cn("selection-label flex cursor-pointer items-center gap-2 font-medium", IS_MOBILE ? "min-h-11" : "min-h-8")}>
                      <input type="radio" className="accent-primary" name={`${mode}-session-${session.id}`}
                        checked={creating} onChange={chooseNew} />
                      {t("新建会话")}
                    </label>
                    <Input
                      aria-label={nameLabel}
                      placeholder={nameLabel}
                      value={agentSelected ? newAgentName : newTmuxSessionName}
                      maxLength={TMUX_SESSION_NAME_MAX_LENGTH}
                      autoCapitalize="none" autoCorrect="off" spellCheck={false}
                      className={cn("min-w-0 flex-[1_1_11rem] bg-background px-2", IS_MOBILE ? "h-11" : "h-8 text-xs md:text-xs")}
                      onFocus={chooseNew}
                      onChange={(event) => {
                        chooseNew();
                        if (agentSelected) setNewAgentName(event.target.value);
                        else setNewTmuxSessionName(event.target.value);
                      }}
                    />
                    {creating && (
                      <p className="basis-full text-muted-foreground">
                        {agentSelected ? t("留空使用自动 ID。名称可能在系统中可见，请勿填写敏感信息。")
                          : t("仅支持英文字母、数字、连字符和下划线，最多 {count} 个字符。", { count: TMUX_SESSION_NAME_MAX_LENGTH })}
                      </p>
                    )}
                  </div>
                  {available.length ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 border-y bg-muted/40 px-2.5 py-1.5">
                        <span className="font-medium">{t("恢复会话（{count}）", { count: available.length })}</span>
                        <span className="text-muted-foreground">{t("恢复时跳过 SSH 启动命令")}</span>
                      </div>
                      <div className="max-h-48 divide-y overflow-y-auto">{available.map(renderSession)}</div>
                    </>
                  ) : (
                    <p className="border-t px-2.5 py-2 text-muted-foreground">{t("暂无可恢复的后台会话")}</p>
                  )}
                </div>
              )}
              {choice === "" && available && <p role="alert" className="text-xs text-warning">{t("原会话已不在列表中，请重新选择。")}</p>}
            </>
          )}
          {selectionError && (
            <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-error-foreground">
              {selectionError}
            </div>
          )}
        </div>

        <div className="flex items-start gap-2 border-t pt-2 text-xs leading-5 text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <p>
            {t("关闭标签或退出应用会断开连接，远端任务继续运行。后台运行会占用网络、CPU 和内存，请留意待授权操作。")}
            {" "}{(background?.active ? background.provider === "agent" : agentSelected)
              ? t("新版 Agent 在远端内存保留当前屏幕和最近 500 行滚动历史。")
              : t("大量输出可能覆盖较早的回滚内容。")}
          </p>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
          <AlertDialogAction disabled={!canSubmit} onClick={enableForSession}>
            {background?.active ? t("开启后台模式") : creating ? t("创建并进入") : t("恢复并进入")}
          </AlertDialogAction>
        </AlertDialogFooter>
        {open && renameTarget && sshConfig && (
          <BackgroundRenameDialog request={renameTarget} onClose={() => setRenameTarget(null)}
            target={`${connector.getSshLoginUser?.() ?? sshConfig.username}@${sshConfig.host}:${sshConfig.port}`}
            onConfirm={async (action) => {
              const sessionId = connector.getBackendSessionId?.();
              const route = connector.getSshRouteKey?.();
              const target = connector.getTmuxTargetKey?.();
              if (!connector.isConnected || !sessionId || !target || route == null) throw new Error("SSH_BACKGROUND_STALE");
              const ssh = { ...sshConfig, username: connector.getSshLoginUser?.() ?? sshConfig.username };
              const sequence = checkSequence.current;
              await renameBackgroundSession(ssh, target, route, action, { sessionId });
              if (sequence !== checkSequence.current) return;
              setCheck((state) => state.status === "available" ? {
                ...state,
                sessions: state.sessions.map((item) => ("id" in item ? item.id : item.name) === action.name
                  ? { ...item, name: action.newName } : item),
              } : state);
              if (action.provider === "tmux") {
                setTmuxChoice((choice) => choice === action.name ? action.newName : choice);
              }
              setSelectionError(null);
              setRenameTarget(null);
            }} />
        )}
        {open && tagTarget && <TmuxSessionTagsDialog target={tagTarget} onClose={() => setTagTarget(null)} />}
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SshActiveTmuxTagsDialog({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const session = useTabsStore((state) => state.sessions.find((candidate) => candidate.id === sessionId));
  const connector = session?.connector?.protocol === "ssh" ? session.connector : undefined;
  const name = session?.sshTmuxSessionName;
  const target = session ? getConnectedBackgroundTagTarget(session) : null;
  const canCheck = Boolean(session?.sshTmuxPersistenceActive && isConnectedBackgroundSession(session) && connector?.checkTmuxCapability && name);
  const [completedLookup, setCompletedLookup] = useState<{
    connector: typeof connector;
    name: typeof name;
  } | null>(null);

  useEffect(() => {
    if (!canCheck) return;

    let cancelled = false;
    void loadConnectedBackgroundTagTarget(sessionId).then(() => {
      if (!cancelled) setCompletedLookup({ connector, name });
    });

    return () => { cancelled = true; };
  }, [canCheck, connector, name, sessionId]);

  const loading = canCheck && !target && !(completedLookup?.connector === connector && completedLookup?.name === name);
  return <TmuxSessionTagsDialog target={target} loading={loading} onClose={onClose} />;
}

interface SshEndTmuxSessionDialogProps {
  sessionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function SshEndTmuxSessionDialog({
  sessionId,
  open,
  onOpenChange,
}: SshEndTmuxSessionDialogProps) {
  const { t } = useI18n();
  const sessions = useTabsStore((state) => state.sessions);
  const updateSession = useTabsStore((state) => state.updateSession);
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState<SshTmuxErrorPresentation | null>(null);

  const session = sessionId
    ? sessions.find((candidate) => candidate.id === sessionId)
    : undefined;
  const connector = session?.type === "ssh" && session.connector?.protocol === "ssh"
    ? session.connector
    : null;

  useEffect(() => {
    if (open) {
      setEnding(false);
      setError(null);
    }
  }, [open, sessionId]);

  if (!IS_SSH_BACKGROUND_MODE_SUPPORTED || !session || !connector) {
    return null;
  }

  const background = getBackgroundSession(session);
  const ssh = session.config?.sshConfig;
  const endRemoteSession = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (ending || !background?.active || !connector.isConnected || !connector.killBackgroundSession) return;
    if (!useTabsStore.getState().sessions.some((s) => s.id === session.id && s.connector === connector)) return;
    if (background.provider === "agent") {
      if (connector.getActiveAgentId?.() !== background.name) return;
      setEnding(true);
      setError(null);
      try {
        await connector.killBackgroundSession();
        onOpenChange(false);
      } catch (killError) {
        setError(getSshTmuxErrorPresentation("delete", killError));
        setEnding(false);
      }
      return;
    }

    const previousBackgroundEnabled = session.sshBackgroundModeEnabled === true;
    const previousTmuxEnabled = session.sshTmuxPersistenceEnabled === true;
    setEnding(true);
    setError(null);
    connector.setTmuxPersistenceEnabled?.(false);
    connector.setBackgroundMode?.(false);
    updateSession(session.id, {
      sshBackgroundModeEnabled: false,
      sshTmuxPersistenceEnabled: false,
    });

    try {
      await connector.killBackgroundSession();
      updateSession(session.id, {
        sshTmuxPersistenceActive: false,
        sshBackgroundModeEnabled: false,
        sshTmuxPersistenceEnabled: false,
      });
      onOpenChange(false);
    } catch (killError) {
      connector.setTmuxPersistenceEnabled?.(previousTmuxEnabled);
      connector.setBackgroundMode?.(previousBackgroundEnabled);
      updateSession(session.id, {
        sshBackgroundModeEnabled: previousBackgroundEnabled,
        sshTmuxPersistenceEnabled: previousTmuxEnabled,
        sshTmuxPersistenceActive: connector.isTmuxPersistenceActive?.() === true,
      });
      setError(getSshTmuxErrorPresentation("delete", killError));
      setEnding(false);
    }
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!ending) onOpenChange(nextOpen);
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("结束远端后台会话？")}</AlertDialogTitle>
          <AlertDialogDescription className="space-y-3 text-left leading-6">
            {ssh && <span className="block break-all font-mono text-xs text-foreground">{connector.getSshLoginUser?.() ?? ssh.username}@{ssh.host}:{ssh.port}</span>}
            <span className="block break-all font-mono text-xs text-foreground">
              {background ? backgroundLabel(background) : "—"}
            </span>
            <span className="block">
              {background?.provider === "agent" ? t("这会结束后台会话的 Shell 和前台任务，并断开已附着的客户端。已脱离终端的进程可能继续运行。此操作无法撤销。") : t("这会终止该后台会话及其中正在运行的所有命令和程序，其他附着客户端也会断开。此操作无法撤销。")}
            </span>
            <span className="block">
              {t("当前终端连接也会断开，并关闭此标签页的后台模式和自动恢复。")}
            </span>
          </AlertDialogDescription>
          {error && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-left text-sm">
              <p role="alert" className="font-medium text-error-foreground">{error.summary}</p>
              {error.technicalDetails && (
                <details className="mt-2 text-xs text-muted-foreground">
                  <summary className="w-fit cursor-pointer">{t("技术详情")}</summary>
                  <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono">{error.technicalDetails}</pre>
                </details>
              )}
            </div>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={ending}>{t("取消")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={ending || !connector.isConnected || !background?.active}
            onClick={endRemoteSession}
          >
            {ending ? t("正在结束…") : t("结束后台会话")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
