import { HoverTooltip } from "@/components/ui/tooltip";
import { useEffect, useRef, useState } from "react";
import { History, LoaderCircle, Plus, Radio, Server, Tag, Trash2 } from "lucide-react";
import type { MouseEvent } from "react";

import { TmuxSessionTagsDialog } from "@/components/dialogs/TmuxSessionTagsDialog";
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
import { Checkbox } from "@/components/ui/checkbox";
import { ContextMenuItem, ContextMenuLabel } from "@/components/ui/context-menu";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n";
import { IS_SSH_BACKGROUND_MODE_SUPPORTED } from "@/lib/platform";
import { isValidTmuxSessionName, TMUX_SESSION_NAME_MAX_LENGTH } from "@/lib/ssh-tmux";
import { cn } from "@/lib/utils";
import { useTabsStore, type TerminalSession } from "@/store/tabs";
import { useSettingsStore } from "@/store/settings";
import {
  getConnectedTmuxTagTarget,
  getTmuxSessionTagsKey,
  isConnectedTmuxSession,
  loadConnectedTmuxTagTarget,
  useTmuxSessionTagsStore,
  type TmuxSessionTagTarget,
} from "@/store/tmux-session-tags";
import { getErrorMessage } from "@/lib/errorUtils";
import { getSshRouteKey } from "@/services/connection/sshLogin";
import { getSshTmuxErrorPresentation, type SshTmuxErrorPresentation } from "@/services/connection/sshTmuxSessions";
import type { SshTmuxSessionInfo } from "@/types/terminal";

const NEW_TMUX_SESSION = null;

type TmuxCheckState =
  | { status: "idle" | "checking" }
  | { status: "available"; version?: string; sessions: SshTmuxSessionInfo[] }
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
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "—";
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
  const tmuxActive = session?.sshTmuxPersistenceActive === true;
  const connected = connector?.isConnected === true;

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
      });
      return;
    }
    if (connected) {
      onRequestEnable(session.id);
    }
  };

  const label = enabled
    ? tmuxActive
      ? t("关闭后台模式（仍留在 tmux 中）")
      : t("关闭此会话的后台模式")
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
      {tmuxActive && (
        <>
          <ContextMenuLabel className="flex max-w-72 items-center gap-2 py-1 text-xs font-normal text-muted-foreground">
            <Server className="h-3.5 w-3.5 shrink-0" />
            <span className="shrink-0">tmux</span>
            <HoverTooltip content={session.sshTmuxSessionName}>
              <span className="truncate font-mono text-foreground">
                {session.sshTmuxSessionName}
              </span>
            </HoverTooltip>
          </ContextMenuLabel>
          {!enabled && (
            <ContextMenuLabel className="max-w-72 py-1 text-xs font-normal text-muted-foreground">
              {t("后台模式已关闭，当前终端仍在 tmux 中，远端任务继续运行。")}
            </ContextMenuLabel>
          )}
          {session.sshTmuxSessionName && connector.checkTmuxCapability && (
            <ContextMenuItem
              className="py-1 text-xs"
              disabled={!connected}
              onSelect={() => onRequestEditTags(session.id)}
            >
              <Tag className="mr-2 h-3.5 w-3.5" />
              {t("编辑 tmux 会话标签")}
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
  const [tmuxCheck, setTmuxCheck] = useState<TmuxCheckState>({ status: "idle" });
  const [tmuxSelected, setTmuxSelected] = useState(false);
  const [tmuxChoice, setTmuxChoice] = useState<string | null>(NEW_TMUX_SESSION);
  const [newTmuxSessionName, setNewTmuxSessionName] = useState("");
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [tagTarget, setTagTarget] = useState<TmuxSessionTagTarget | null>(null);
  const checkSequence = useRef(0);

  const session = sessionId
    ? sessions.find((candidate) => candidate.id === sessionId)
    : undefined;
  const connector = session?.type === "ssh" && session.connector?.protocol === "ssh"
    ? session.connector
    : null;
  const tmuxActive = session?.sshTmuxPersistenceActive === true;
  const useTmux = !tmuxActive && tmuxCheck.status === "available" && tmuxSelected;

  useEffect(() => {
    const sequence = ++checkSequence.current;
    setTmuxCheck({ status: open && !tmuxActive ? "checking" : "idle" });
    setTmuxSelected(false);
    setTmuxChoice(NEW_TMUX_SESSION);
    setNewTmuxSessionName("");
    setSelectionError(null);
    setTagTarget(null);

    if (!open || tmuxActive || !connector?.isConnected) {
      return;
    }

    void connector.checkTmuxCapability?.().then((capability) => {
      if (sequence !== checkSequence.current) return;
      if (capability?.available) {
        setTmuxCheck({
          status: "available",
          version: capability.version,
          sessions: capability.sessions,
        });
      } else {
        setTmuxCheck({ status: "unavailable" });
      }
    }).catch((error: unknown) => {
      if (sequence === checkSequence.current) {
        setTmuxCheck({ status: "failed", error: getErrorMessage(error) });
      }
    });
    return () => {
      ++checkSequence.current;
    };
  }, [connector, open, sessionId, tmuxActive]);

  if (!IS_SSH_BACKGROUND_MODE_SUPPORTED || !session || !connector) {
    return null;
  }

  const sshConfig = session.config?.sshConfig;

  const enableForSession = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!connector.isConnected) return;
    let tmuxSessionName = session.sshTmuxSessionName ?? session.id;
    if (useTmux) {
      if (sshConfig?.proxyId && connector.getSshRouteKey?.() !== getSshRouteKey(sshConfig.proxyId)) {
        setSelectionError(t("SSH 代理路径已变化，请重新打开连接。"));
        return;
      }
      if (tmuxChoice === NEW_TMUX_SESSION) {
        const normalizedName = newTmuxSessionName.trim();
        if (!isValidTmuxSessionName(normalizedName)) {
          setSelectionError(t("请输入 tmux 会话名称，仅支持英文字母、数字、连字符和下划线（最多 {count} 个字符）。", {
            count: TMUX_SESSION_NAME_MAX_LENGTH,
          }));
          return;
        }

        tmuxSessionName = normalizedName;
        if (tmuxCheck.sessions.some((candidate) => candidate.name === tmuxSessionName)) {
          setSelectionError(t("同名 tmux 会话已存在，请选择恢复已有会话或更换名称。"));
          return;
        }
      } else {
        tmuxSessionName = tmuxChoice;
      }
      const latestSessions = useTabsStore.getState().sessions;
      const latestCurrentSession = latestSessions.find((candidate) => candidate.id === session.id) ?? session;
      if (isTmuxSessionUsedByAnotherTab(latestCurrentSession, latestSessions, tmuxSessionName)) {
        setSelectionError(t("所选 tmux 会话已被另一个 LazyTerm 标签页使用，请选择其他会话。"));
        return;
      }
    }

    setSelectionError(null);
    updateSession(session.id, {
      sshBackgroundModeEnabled: true,
      sshTmuxPersistenceEnabled: tmuxActive || useTmux,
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
      <AlertDialogContent className="max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>{t("开启当前 SSH 会话的后台模式？")}</AlertDialogTitle>
          <AlertDialogDescription className="space-y-3 text-left leading-6">
            <span className="block">
              {t("开启后，LazyTerm 会持续维护当前 SSH 会话，直到你关闭该会话或退出应用。")}
            </span>
            <span className="block font-medium text-foreground/90">
              {t("请注意以下限制和风险：")}
            </span>
            <span className="block">• {t("后台会话仍会消耗本机网络以及远端 CPU、内存等资源。")}</span>
            <span className="block">• {t("隐藏的会话可能正在等待确认、授权或其他交互输入。")}</span>
            <span className="block">• {t("大量持续输出会占用终端回滚缓冲区，较早的内容可能被丢弃。")}</span>
            <span className="block">• {t("未使用 tmux 时，SSH 断线后无法恢复原进程和 TUI 状态。")}</span>

            {tmuxActive ? (
              <span className="block rounded-md border border-border/60 bg-muted/30 p-3 text-foreground/90">
                <span className="block break-all font-mono text-xs">
                  {t("tmux 会话：{name}", { name: session.sshTmuxSessionName ?? "—" })}
                </span>
                {t("当前终端仍在此 tmux 会话中。开启后台模式将沿用此会话，无需重连，也不会创建新会话。")}
              </span>
            ) : (
            <span className="block rounded-md border border-border/60 bg-muted/30 p-3 text-foreground/90">
              {tmuxCheck.status === "checking" && (
                <span className="flex items-center gap-2">
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  {t("正在检测当前服务器是否支持 tmux…")}
                </span>
              )}
              {tmuxCheck.status === "available" && (
                <span className="block space-y-3">
                  <label className="flex cursor-pointer items-start gap-2.5">
                    <Checkbox
                      className="mt-1"
                      checked={tmuxSelected}
                      onCheckedChange={(checked) => {
                        setTmuxSelected(checked === true);
                        setSelectionError(null);
                      }}
                    />
                    <span>
                      <span className="block font-medium">{t("使用 tmux 创建或恢复可恢复会话")}</span>
                      <span className="block text-xs text-muted-foreground">
                        {tmuxCheck.version
                          ? t("检测到 {version}。选择 tmux 后，确认时会立即重连并进入所选会话。", { version: tmuxCheck.version })
                          : t("检测到 tmux。选择后，确认时会立即重连并进入所选会话。")}
                      </span>
                    </span>
                  </label>

                  {tmuxSelected && (
                    <span className="block space-y-2 border-t border-border/60 pt-3">
                      <span className="block text-xs text-muted-foreground">
                        {tmuxCheck.sessions.length > 0
                          ? t("发现 {count} 个可恢复会话，请选择要恢复的会话或创建新会话。", { count: tmuxCheck.sessions.length })
                          : t("未发现已有 tmux 会话，将创建一个新会话。")}
                      </span>
                      <label className="selectable-row flex cursor-pointer items-start gap-2 rounded-md border border-border/70 bg-background/60 p-2.5 hover:bg-list-hover">
                        <input
                          type="radio"
                          name={`tmux-session-${session.id}`}
                          className="mt-1 accent-primary"
                          checked={tmuxChoice === NEW_TMUX_SESSION}
                          onChange={() => {
                            setTmuxChoice(NEW_TMUX_SESSION);
                            setSelectionError(null);
                          }}
                        />
                        <Plus className="mt-0.5 h-4 w-4 shrink-0 text-success" />
                        <span className="min-w-0 flex-1">
                          <span className="selection-label block font-medium">{t("创建新的 tmux 会话")}</span>
                          <span className="block text-xs text-muted-foreground">
                            {t("创建一个与其他标签页相互独立的后台会话。")}
                          </span>
                          <span className="mt-2 block space-y-1.5">
                            <span className="block text-xs font-medium text-foreground">
                              {t("tmux 会话名称")}
                            </span>
                            <span className="flex items-center rounded-md border border-input bg-background focus-within:ring-focus focus-within:ring-ring">
                              <Input
                                value={newTmuxSessionName}
                                maxLength={TMUX_SESSION_NAME_MAX_LENGTH}
                                placeholder="codex-project"
                                autoCapitalize="none"
                                autoCorrect="off"
                                spellCheck={false}
                                className="h-8 min-w-0 rounded-none border-0 bg-transparent px-2 font-mono text-xs shadow-none focus-visible:ring-0"
                                onFocus={() => setTmuxChoice(NEW_TMUX_SESSION)}
                                onChange={(event) => {
                                  setNewTmuxSessionName(event.target.value);
                                  setTmuxChoice(NEW_TMUX_SESSION);
                                  setSelectionError(null);
                                }}
                              />
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {t("仅支持英文字母、数字、连字符和下划线，最多 {count} 个字符。", {
                                count: TMUX_SESSION_NAME_MAX_LENGTH,
                              })}
                            </span>
                          </span>
                        </span>
                      </label>

                      {tmuxCheck.sessions.length > 0 && (
                        <span className="block max-h-48 space-y-2 overflow-y-auto pr-1">
                          {tmuxCheck.sessions.map((tmuxSession) => {
                            const usedByAnotherTab = isTmuxSessionUsedByAnotherTab(
                              session,
                              sessions,
                              tmuxSession.name,
                            );
                            const hasAttachedClients = tmuxSession.attachedClients > 0;
                            const attachedClientsBlocked = hasAttachedClients && !detachOtherClients;
                            const unavailable = usedByAnotherTab || attachedClientsBlocked;
                            const tagKey = sshConfig ? getTmuxSessionTagsKey(sshConfig, tmuxSession, connector.getSshRouteKey?.()) : undefined;
                            const tags = tagKey ? tagsBySession[tagKey] : undefined;
                            const tagSummary = tags?.length ? t("标签：{tags}", { tags: tags.join(" · ") }) : undefined;
                            const tagAction = tags?.length ? t("编辑标签") : t("添加标签");
                            return (
                              <span
                                key={tmuxSession.name}
                                className="flex items-start gap-1 rounded-md border border-border/70 bg-background/60"
                              >
                                <HoverTooltip content={tagSummary}>
                                  <label className={cn(
                                    "selectable-row flex min-w-0 flex-1 items-start gap-2 rounded-md p-2.5",
                                    unavailable ? "cursor-not-allowed opacity-disabled" : "cursor-pointer hover:bg-list-hover",
                                  )}>
                                    <input
                                      type="radio"
                                      name={`tmux-session-${session.id}`}
                                      className="mt-1 accent-primary"
                                      checked={tmuxChoice === tmuxSession.name}
                                      disabled={unavailable}
                                      onChange={() => {
                                        setTmuxChoice(tmuxSession.name);
                                        setSelectionError(null);
                                      }}
                                    />
                                    <History className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                                    <span className="min-w-0">
                                      <span className="selection-label block truncate font-mono text-xs font-medium text-foreground">
                                        {tmuxSession.name}
                                      </span>
                                      <span className="block text-xs text-muted-foreground">
                                        {t("上次活动 {time} · {windows} 个窗口 · {clients} 个已附着客户端", {
                                          time: formatTmuxTimestamp(
                                            tmuxSession.lastActivityAt || tmuxSession.createdAt,
                                            locale,
                                          ),
                                          windows: tmuxSession.windows,
                                          clients: tmuxSession.attachedClients,
                                        })}
                                      </span>
                                      {usedByAnotherTab && (
                                        <span className="block text-xs text-warning">
                                          {t("此会话已被另一个 LazyTerm 标签页使用")}
                                        </span>
                                      )}
                                      {!usedByAnotherTab && attachedClientsBlocked && (
                                        <span className="block text-xs text-warning">
                                          {t("此会话已有客户端附着，暂不可恢复")}
                                        </span>
                                      )}
                                    </span>
                                  </label>
                                </HoverTooltip>
                                {tagKey && (
                                  <HoverTooltip content={tagSummary ? `${tagAction}\n${tagSummary}` : tagAction}>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon-xs"
                                      className="mr-1.5 mt-1.5 shrink-0 text-muted-foreground"
                                      aria-label={`${tagAction} (${tmuxSession.name})`}
                                      onClick={() => setTagTarget({ key: tagKey, name: tmuxSession.name })}
                                    >
                                      <Tag />
                                    </Button>
                                  </HoverTooltip>
                                )}
                              </span>
                            );
                          })}
                        </span>
                      )}

                      {tmuxChoice !== NEW_TMUX_SESSION && (
                        <span className="block text-xs text-muted-foreground">
                          {t("恢复已有 tmux 会话时不会再次执行 SSH 启动命令。")}
                        </span>
                      )}
                      {selectionError && (
                        <span className="block rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs text-error-foreground">
                          {selectionError}
                        </span>
                      )}
                    </span>
                  )}
                </span>
              )}
              {tmuxCheck.status === "unavailable" && (
                <span>{t("当前服务器未检测到 tmux，只能保持当前 SSH 连接。")}</span>
              )}
              {tmuxCheck.status === "failed" && (
                <span className="text-error-foreground">
                  {t("无法完成 tmux 检测，只能保持当前 SSH 连接。")}
                  <span className="mt-2 block select-text whitespace-pre-wrap break-words font-mono text-xs text-muted-foreground">
                    {tmuxCheck.error}
                  </span>
                </span>
              )}
            </span>
            )}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
          <AlertDialogAction
            disabled={tmuxCheck.status === "checking" || !connector.isConnected}
            onClick={enableForSession}
          >
            {useTmux
              ? t("立即重连并进入 tmux 会话")
              : t("了解风险并为当前会话开启")}
          </AlertDialogAction>
        </AlertDialogFooter>
        {open && tagTarget && <TmuxSessionTagsDialog target={tagTarget} onClose={() => setTagTarget(null)} />}
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SshActiveTmuxTagsDialog({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const session = useTabsStore((state) => state.sessions.find((candidate) => candidate.id === sessionId));
  const connector = session?.connector?.protocol === "ssh" ? session.connector : undefined;
  const name = session?.sshTmuxSessionName;
  const target = session ? getConnectedTmuxTagTarget(session) : null;
  const canCheck = Boolean(session && isConnectedTmuxSession(session) && connector?.checkTmuxCapability && name);
  const [completedLookup, setCompletedLookup] = useState<{
    connector: typeof connector;
    name: typeof name;
  } | null>(null);

  useEffect(() => {
    if (!canCheck) return;

    let cancelled = false;
    void loadConnectedTmuxTagTarget(sessionId).then(() => {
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

  const endRemoteSession = async (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (ending || !connector.isConnected || !connector.killTmuxSession) return;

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
      await connector.killTmuxSession();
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
            <span className="block font-mono text-xs text-foreground">
              {t("tmux 会话：{name}", { name: session.sshTmuxSessionName ?? "—" })}
            </span>
            <span className="block">
              {t("这会终止该 tmux 会话及其中正在运行的所有命令和程序，其他附着客户端也会断开。此操作无法撤销。")}
            </span>
            <span className="block">
              {t("当前终端连接也会断开，并关闭此标签页的后台模式和 tmux 自动恢复。")}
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
            disabled={ending || !connector.isConnected || !session.sshTmuxPersistenceActive}
            onClick={endRemoteSession}
          >
            {ending ? t("正在结束…") : t("结束远端会话")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
