import { useEffect, useRef, useState } from "react";
import { MoodButton } from "@/components/layout/MoodButton";
import {
  FolderOpen,
  History,
  ListChecks,
  Send,
  Settings2,
  TerminalSquare,
} from "lucide-react";

import { PaneContainer } from "@/components/layout/PaneContainer";
import { HistoryModule } from "@/components/modules/HistoryModule";
import { QuickCommandManagerDialog } from "@/components/modules/QuickCommandManagerDialog";
import { SessionModule } from "@/components/modules/SessionModule";
import { TabBar } from "@/components/modules/TabBar";
import { MobileTerminalKeyBar } from "@/components/terminal/MobileTerminalKeyBar";
import { MobileTerminalKeyBarEditorDialog } from "@/components/terminal/MobileTerminalKeyBarEditorDialog";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useI18n } from "@/i18n";
import { useAndroidBackHandler } from "@/hooks/useAndroidBackHandler";
import { ANDROID_BACK_PRIORITY } from "@/lib/android-back";
import { IS_IOS } from "@/lib/platform";
import { emitTerminalCommandSubmitted } from "@/lib/terminal-command-events";
import { cn } from "@/lib/utils";
import { useQuickCommandsStore } from "@/store/quick-commands";
import { useSettingsStore } from "@/store/settings";
import { useSettingsDialogStore } from "@/store/settings-dialog";
import { getFocusedSession, useFocusedSession } from "@/store/panes";
import type { ITerminalConnector, SessionConnector } from "@/types/terminal";

type MobilePanel = "sessions" | "history" | "commands" | null;

function isTerminalConnector(connector: SessionConnector | undefined): connector is ITerminalConnector {
  return connector !== undefined && connector.protocol !== "rdp" && connector.protocol !== "vnc";
}

export function MobileAppShell() {
  const { t } = useI18n();
  const shellRef = useRef<HTMLDivElement>(null);
  const [activePanel, setActivePanel] = useState<MobilePanel>(null);
  const [commandManagerOpen, setCommandManagerOpen] = useState(false);
  const [terminalKeyEditorOpen, setTerminalKeyEditorOpen] = useState(false);
  const commands = useQuickCommandsStore((state) => state.commands);
  const mobileHistoryVisible = useSettingsStore((state) => state.mobileHistoryVisible);
  const mobileQuickCommandsVisible = useSettingsStore((state) => state.mobileQuickCommandsVisible);
  const mobileTerminalKeysVisible = useSettingsStore((state) => state.mobileTerminalKeysVisible);
  const focusSession = useFocusedSession();
  const focusSessionId = focusSession?.id ?? null;
  const previousFocusSessionIdRef = useRef(focusSessionId);
  const openSettings = useSettingsDialogStore((state) => state.openSettings);
  const connector = focusSession?.connector;
  // Connector identity stays stable while connecting. Use the subscribed
  // status so React's compiler does not cache a mutable isConnected getter.
  const canWrite = focusSession?.connectionStatus.phase === "connected"
    && isTerminalConnector(connector);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;

    const visualViewport = window.visualViewport;
    let updateFrame: number | null = null;

    const applyViewportHeight = () => {
      updateFrame = null;
      const viewportHeight = Math.min(
        window.innerHeight,
        visualViewport?.height ?? window.innerHeight,
      );
      shell.style.setProperty(
        "--mobile-app-viewport-height",
        `${Math.max(1, Math.round(viewportHeight))}px`,
      );
      if (IS_IOS) {
        const root = document.documentElement;
        root.style.setProperty("--ios-visible-top", `${visualViewport?.offsetTop ?? 0}px`);
        root.style.setProperty("--ios-visible-height", `${viewportHeight}px`);
      }
    };

    const scheduleViewportHeightUpdate = () => {
      if (updateFrame !== null) return;
      updateFrame = window.requestAnimationFrame(applyViewportHeight);
    };

    applyViewportHeight();
    window.addEventListener("resize", scheduleViewportHeightUpdate);
    visualViewport?.addEventListener("resize", scheduleViewportHeightUpdate);
    visualViewport?.addEventListener("scroll", scheduleViewportHeightUpdate);

    return () => {
      if (updateFrame !== null) window.cancelAnimationFrame(updateFrame);
      window.removeEventListener("resize", scheduleViewportHeightUpdate);
      visualViewport?.removeEventListener("resize", scheduleViewportHeightUpdate);
      visualViewport?.removeEventListener("scroll", scheduleViewportHeightUpdate);
      shell.style.removeProperty("--mobile-app-viewport-height");
      if (IS_IOS) {
        document.documentElement.style.removeProperty("--ios-visible-top");
        document.documentElement.style.removeProperty("--ios-visible-height");
      }
    };
  }, []);

  useAndroidBackHandler(activePanel !== null, () => {
    setActivePanel(null);
    return true;
  }, ANDROID_BACK_PRIORITY.panel);

  useEffect(() => {
    const previousFocusSessionId = previousFocusSessionIdRef.current;
    previousFocusSessionIdRef.current = focusSessionId;
    if (
      activePanel !== "sessions"
      || !focusSessionId
      || focusSessionId === previousFocusSessionId
    ) {
      return;
    }

    setActivePanel(null);
    window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event("lazy-term-focus"));
    });
  }, [activePanel, focusSessionId]);

  useEffect(() => {
    setActivePanel((current) => {
      if (current === "history" && !mobileHistoryVisible) return null;
      if (current === "commands" && !mobileQuickCommandsVisible) return null;
      return current;
    });
    if (!mobileQuickCommandsVisible) setCommandManagerOpen(false);
  }, [mobileHistoryVisible, mobileQuickCommandsVisible]);

  const writeToTerminal = (data: string) => {
    if (getFocusedSession()?.connector !== connector || !canWrite || !isTerminalConnector(connector) || !connector.isConnected) return;
    connector.write(data);
    const focusedElement = document.activeElement;
    const terminalHasFocus = focusedElement instanceof HTMLTextAreaElement
      && focusedElement.classList.contains("xterm-helper-textarea")
      && focusedElement.closest<HTMLElement>("[data-session-id]")?.dataset.sessionId === focusSessionId;
    if (!terminalHasFocus) window.dispatchEvent(new Event("lazy-term-focus"));
  };

  const runCommand = (command: string) => {
    if (!focusSessionId || !canWrite || getFocusedSession()?.id !== focusSessionId) return;
    emitTerminalCommandSubmitted(focusSessionId, command);
    writeToTerminal(`${command}\r`);
    setActivePanel(null);
  };

  const allNavItems: Array<{
    id: Exclude<MobilePanel, null> | "terminal";
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "terminal", label: t("终端"), icon: TerminalSquare },
    { id: "sessions", label: t("会话"), icon: FolderOpen },
    { id: "history", label: t("历史命令"), icon: History },
    { id: "commands", label: t("快捷命令"), icon: ListChecks },
  ];
  const navItems = allNavItems.filter(({ id }) => (
    (id !== "history" || mobileHistoryVisible)
    && (id !== "commands" || mobileQuickCommandsVisible)
  ));

  return (
    <div
      ref={shellRef}
      className={cn(
        "mobile-app-shell",
        !mobileTerminalKeysVisible && "mobile-terminal-keys-hidden",
      )}
    >
      <header className="mobile-app-header">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold tracking-wide">LazyTerm</span>
            <MoodButton />
          </div>
          <div className="truncate text-[10px] text-muted-foreground">{focusSession?.title || "SSH"}</div>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-10 w-10 rounded-md"
          onClick={() => openSettings()}
          aria-label={t("系统设置")}
        >
          <Settings2 className="h-4 w-4" />
        </Button>
      </header>

      <div className="mobile-tabbar">
        <TabBar onTabActivate={() => setActivePanel(null)} />
      </div>

      <main className="mobile-terminal-stage">
        <PaneContainer />

        {activePanel && (
          <aside className="mobile-workspace-panel">
            {activePanel === "sessions" && <SessionModule onTmuxSessionOpen={() => setActivePanel(null)} />}
            {activePanel === "history" && mobileHistoryVisible && <HistoryModule />}
            {activePanel === "commands" && mobileQuickCommandsVisible && (
              <div className="module-shell">
                <div className="module-header shrink-0 border-b-0">
                  <span className="module-heading truncate text-[15px]">{t("快捷命令")}</span>
                  <Button type="button" variant="outline" size="sm" onClick={() => setCommandManagerOpen(true)}>
                    {t("管理快捷命令")}
                  </Button>
                </div>
                <ScrollArea className="min-h-0 flex-1">
                  <div className="grid gap-2 p-3">
                    {commands.length === 0 ? (
                      <div className="py-10 text-center text-sm text-muted-foreground">{t("暂无快捷命令")}</div>
                    ) : commands.map((command) => (
                      <Button
                        key={command.id}
                        type="button"
                        variant="outline"
                        className="h-auto min-h-12 justify-between gap-3 px-4 py-3 text-left"
                        disabled={!canWrite}
                        onClick={() => runCommand(command.command)}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{command.label}</span>
                          <code className="block truncate text-[11px] text-muted-foreground">{command.command}</code>
                        </span>
                        <Send className="h-4 w-4 shrink-0" />
                      </Button>
                    ))}
                  </div>
                </ScrollArea>
                {!canWrite && (
                  <div className="border-t border-border/55 px-4 py-2 text-center text-xs text-muted-foreground">
                    {t("当前终端未连接")}
                  </div>
                )}
              </div>
            )}
          </aside>
        )}
      </main>

      {mobileTerminalKeysVisible && (
        <MobileTerminalKeyBar
          disabled={!canWrite}
          onEdit={() => setTerminalKeyEditorOpen(true)}
          onSend={writeToTerminal}
        />
      )}

      <nav className="mobile-bottom-nav">
        {navItems.map(({ id, label, icon: Icon }) => {
          const active = id === "terminal" ? activePanel === null : activePanel === id;
          return (
            <button
              key={id}
              type="button"
              className={cn("mobile-bottom-nav-item", active && "is-active")}
              onClick={() => {
                if (id === "terminal") setActivePanel(null);
                else setActivePanel((current) => current === id ? null : id);
              }}
            >
              <Icon className="h-5 w-5" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <QuickCommandManagerDialog open={commandManagerOpen} onOpenChange={setCommandManagerOpen} />
      <MobileTerminalKeyBarEditorDialog
        open={terminalKeyEditorOpen}
        onOpenChange={setTerminalKeyEditorOpen}
      />
    </div>
  );
}
