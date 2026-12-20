import { HoverTooltip } from "@/components/ui/tooltip";
import { useMemo, useState } from "react";
import { useHistoryStore } from "@/store/history";
import { useTabsStore } from "@/store/tabs";
import { getFocusedSession } from "@/store/panes";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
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
import { Trash2, Search, X, Send, History } from "lucide-react";
import type { ITerminalConnector, SessionConnector } from "@/types/terminal";
import { useI18n } from "@/i18n";
import { emitTerminalCommandSubmitted } from "@/lib/terminal-command-events";
import { ModuleSearchHeader } from "./ModuleSearchHeader";
import { IS_ANDROID } from "@/lib/platform";
import { AndroidHistoryRow } from "./AndroidHistoryRow";
import { toast } from "@/components/ui/toast";

function isTerminalConnector(connector: SessionConnector | undefined): connector is ITerminalConnector {
  return connector !== undefined && connector.protocol !== "rdp" && connector.protocol !== "vnc";
}

export function HistoryModule({ onSent }: { onSent?: () => void } = {}) {
  const { t } = useI18n();
  const commands = useHistoryStore((state) => state.commands);
  const clearCommands = useHistoryStore((state) => state.clearCommands);
  const removeCommand = useHistoryStore((state) => state.removeCommand);
  const [searchQuery, setSearchQuery] = useState("");
  const [sendToAllState, setSendToAllState] = useState<{ open: boolean; command: string }>({ open: false, command: "" });
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  // 搜索过滤
  const filteredCommands = useMemo(() => {
    if (!searchQuery.trim()) return commands;
    return commands.filter((cmd) =>
      cmd.command.toLowerCase().includes(searchQuery.toLowerCase())
    );
  }, [commands, searchQuery]);

  // 发送命令到焦点会话的终端
  const sendCommand = (command: string) => {
    const focusSession = getFocusedSession();
    if (focusSession?.connector?.isConnected && isTerminalConnector(focusSession.connector)) {
      emitTerminalCommandSubmitted(focusSession.id, command);
      focusSession.connector.write(command + "\r");
      onSent?.();
    } else if (IS_ANDROID) {
      toast.info(t("当前终端未连接"));
    }
  };

  return (
    <div className="module-shell">
      {/* 头部区域 */}
      <ModuleSearchHeader
        title={t("历史命令")}
        icon={History}
        searchLabel={t("搜索历史命令")}
        query={searchQuery}
        onQueryChange={setSearchQuery}
        className="history-module-header"
      >
        {commands.length > 0 && (
          <HoverTooltip content={t("清空所有历史")}>
            <Button
              variant="ghost"
              size="sm"
              className="history-header-action-button hover:text-destructive"
              onClick={() => setClearConfirmOpen(true)}
              aria-label={t("清空所有历史")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </HoverTooltip>
        )}
      </ModuleSearchHeader>

      {/* 列表区域 */}
      <div className="relative flex-1 min-h-0 w-full overflow-hidden">
        <ScrollArea showScrollHints className="h-full w-full overflow-x-hidden">
          <div className="px-3 py-1.5">
            {filteredCommands.length === 0 && (
              <div className="module-empty-state">
                {searchQuery.trim()
                  ? <Search className="h-9 w-9 rounded-lg bg-muted/50 p-2" aria-hidden="true" />
                  : <History className="h-9 w-9 rounded-lg bg-muted/50 p-2" aria-hidden="true" />}
                <p>{searchQuery.trim() ? t("无匹配结果") : t("暂无历史记录")}</p>
              </div>
            )}
            {filteredCommands.map((cmd) => IS_ANDROID ? (
              <AndroidHistoryRow
                key={cmd.id}
                command={cmd.command}
                onSend={sendCommand}
                onSendAll={() => setSendToAllState({ open: true, command: cmd.command })}
                onRemove={() => removeCommand(cmd.id)}
              />
            ) : (
              <div
                key={cmd.id}
                className="group relative flex h-8 w-full items-center overflow-hidden rounded-md transition-colors hover:bg-accent/50 focus-within:bg-accent/50"
              >
                <HoverTooltip content={t("点击执行: {command}", { command: cmd.command })}>
                  <button
                    type="button"
                    className="mobile-history-command flex h-full w-full min-w-0 cursor-pointer items-center rounded-md px-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/60 group-hover:pr-14 group-focus-within:pr-14"
                    onClick={() => sendCommand(cmd.command)}
                  >
                    <code className="block w-full truncate font-mono text-xs leading-5 text-foreground/85 group-hover:text-foreground">
                      {cmd.command}
                    </code>
                  </button>
                </HoverTooltip>

                {/* 操作按钮：hover 或键盘聚焦时显示 */}
                <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                  <HoverTooltip content={t("发送到全部")}>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="hover:bg-accent/80 hover:text-foreground"
                      onClick={() => setSendToAllState({ open: true, command: cmd.command })}
                      aria-label={t("发送到全部")}
                    >
                      <Send className="h-3 w-3" />
                    </Button>
                  </HoverTooltip>
                  <HoverTooltip content={t("删除此条")}>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      className="hover:bg-destructive/20 hover:text-destructive"
                      onClick={() => removeCommand(cmd.id)}
                      aria-label={t("删除此条")}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </HoverTooltip>
                </div>
              </div>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* 发送到全部确认弹窗 */}
      <AlertDialog open={sendToAllState.open} onOpenChange={(open) => !open && setSendToAllState({ open: false, command: "" })}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("发送到全部")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("确认将此命令发送到所有标签页？")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSendToAllState({ open: false, command: "" })}>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => {
              let sent = false;
              useTabsStore.getState().sessions.forEach((session) => {
                if (
                  session.connector?.isConnected
                  && isTerminalConnector(session.connector)
                ) {
                  emitTerminalCommandSubmitted(session.id, sendToAllState.command);
                  session.connector.write(sendToAllState.command + "\r");
                  sent = true;
                }
              });
              setSendToAllState({ open: false, command: "" });
              if (sent) onSent?.();
              else if (IS_ANDROID) toast.info(t("当前终端未连接"));
            }}>{t("确认发送")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 清空历史确认弹窗 */}
      <AlertDialog open={clearConfirmOpen} onOpenChange={(open) => { if (!open) setClearConfirmOpen(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("清空所有历史")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("清空所有历史命令？此操作不可恢复。")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setClearConfirmOpen(false)}>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => { clearCommands(); setClearConfirmOpen(false); }}>{t("确认清空")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
}
