import { useEffect } from "react";
import { X } from "lucide-react";
import { useSettingsStore } from "@/store/settings";
import { useSlotConfigStore } from "@/store/slot-config";
import { Button } from "@/components/ui/button";
import { TopSlot } from "@/components/layout/TopSlot";
import { BottomSlot } from "@/components/layout/BottomSlot";
import {
  getTitleBarActivities,
  getValidActivityModules,
  useActivitySlotConfig,
} from "@/components/layout/activity-registry";
import { SftpSidebar } from "@/components/layout/SftpSidebar";
import { AiModule } from "@/components/modules/AiModule";
import { getSftpPanelSide, SFTP_MODULE_ID } from "@/config/default-slot-config";
import { computeWorkspaceLayout } from "@/components/layout/workspace-layout";
import { useI18n } from "@/i18n";
import { useFocusedSession } from "@/store/panes";
import { useViewMode } from "@/hooks/useViewMode";
import { ResizeHandle } from "@/components/layout/ResizeHandle";
import { cn } from "@/lib/utils";
import { AI_MODULE_ID, isAiConfigured, useAiConfigStore } from "@/store/ai";
import { useSftpPanelStore } from "@/store/sftp-panel";

export function SlotManager() {
  const { t } = useI18n();
  const leftPanelWidth = useSettingsStore((state) => state.leftPanelWidth);
  const rightPanelWidth = useSettingsStore((state) => state.rightPanelWidth);
  const topPanelHeight = useSettingsStore((state) => state.topPanelHeight);
  const bottomPanelHeight = useSettingsStore((state) => state.bottomPanelHeight);
  const topPanelCollapsed = useSettingsStore((state) => state.topPanelCollapsed);
  const bottomPanelCollapsed = useSettingsStore((state) => state.bottomPanelCollapsed);
  const uiOpacity = useSettingsStore((state) => state.uiOpacity);
  const backgroundImageEnabled = useSettingsStore((state) => state.backgroundImageEnabled);
  const backgroundImage = useSettingsStore((state) => state.backgroundImage);
  const quickCommandDisplayMode = useSettingsStore((state) => state.quickCommandDisplayMode);
  const currentConfig = useActivitySlotConfig();
  const setSlotCollapsed = useSlotConfigStore((state) => state.setSlotCollapsed);
  const setSftpVisibility = useSftpPanelStore((state) => state.setVisibility);
  const aiConfigured = useAiConfigStore(isAiConfigured);
  const { isFocus, isImmersive } = useViewMode();
  const focusSession = useFocusedSession();
  const {
    isRdpActive,
    shouldHideQuickCmdBar,
    effectiveBottomRowHeight,
    hideLeft,
    hideRight,
    openLeftPanelWidth,
    openRightPanelWidth,
  } = computeWorkspaceLayout({
    slotConfig: currentConfig,
    aiConfigured,
    focusSession,
    isImmersive,
    isFocus,
    leftPanelWidth,
    rightPanelWidth,
    bottomPanelHeight,
    bottomPanelCollapsed,
    quickCommandDisplayMode,
  });
  const effectiveFooterHeight = `${effectiveBottomRowHeight}px`;
  const { visibleActivities } = getTitleBarActivities(currentConfig, aiConfigured, isRdpActive);

  const panelOpacityStyle = backgroundImageEnabled && backgroundImage
    ? { backgroundColor: `color-mix(in srgb, var(--color-background) ${uiOpacity}%, transparent)` }
    : {};

  useEffect(() => {
    if (!isRdpActive || isImmersive) return;

    for (const side of ["left", "right"] as const) {
      const slot = currentConfig[side];
      if (slot.activeModule === "HistoryModule" && !slot.collapsed) {
        setSlotCollapsed(side, true);
      }
    }
  }, [currentConfig, isImmersive, isRdpActive, setSlotCollapsed]);

  const sftpSide = getSftpPanelSide(currentConfig);
  const aiSide = (["left", "right"] as const).find((side) => currentConfig[side].modules.includes(AI_MODULE_ID));
  const renderActivityPanel = (side: "left" | "right", retainedModule?: typeof SFTP_MODULE_ID | typeof AI_MODULE_ID) => {
    const slot = currentConfig[side];
    const activeDefinition = getValidActivityModules([slot.activeModule], aiConfigured)[0];
    const hidden = side === "left" ? hideLeft : hideRight;

    const activeId = activeDefinition?.id;
    const isRetained = activeId === SFTP_MODULE_ID || activeId === AI_MODULE_ID;
    const visible = !hidden && !slot.collapsed && !!activeId &&
      (retainedModule ? activeId === retainedModule : !isRetained);
    if (!visible && !retainedModule) return null;

    const Component = retainedModule ? undefined : activeDefinition?.component;
    const width = side === "left" ? leftPanelWidth : rightPanelWidth;
    const showCloseButton = visible && !visibleActivities.some((activity) => (
      activity.side === side && activity.id === activeDefinition?.id && !activity.disabled
    ));

    return (
      <aside
        id={visible ? `slot-${side}` : undefined}
        hidden={!visible}
        className={cn(
          "activity-panel-overlay panel-surface duration-150 motion-reduce:animate-none",
          showCloseButton && "activity-panel-overlay--with-close",
          side === "left"
            ? "activity-panel-overlay--left animate-in slide-in-from-left-2"
            : "activity-panel-overlay--right animate-in slide-in-from-right-2",
        )}
        style={{
          width: `${width}px`,
          ...panelOpacityStyle,
        }}
      >
        {showCloseButton && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="activity-panel-close"
            aria-label={t("关闭模块面板")}
            onClick={() => {
              if (retainedModule === SFTP_MODULE_ID) setSftpVisibility("collapsed");
              else setSlotCollapsed(side, true);
            }}
          >
            <X className="h-4 w-4" />
          </Button>
        )}
        {Component && <Component />}
        {retainedModule === SFTP_MODULE_ID && <SftpSidebar visible={visible} />}
        {retainedModule === AI_MODULE_ID && <AiModule visible={visible} />}
        {visible && <ResizeHandle side={side} />}
      </aside>
    );
  };

  return (
    <>
      {renderActivityPanel("left")}

      {!isImmersive && (
        <header
          id="slot-mid-top"
          className="workspace-tabs relative z-10 overflow-hidden"
          style={{
            gridArea: "mid-top",
            height: topPanelCollapsed ? "0px" : `${topPanelHeight}px`,
            marginLeft: `calc(${openLeftPanelWidth}px + var(--workspace-inset) + 1px)`,
            marginRight: `calc(${openRightPanelWidth}px + var(--workspace-inset) + 1px)`,
            ...panelOpacityStyle,
          }}
        >
          <TopSlot />
        </header>
      )}

      {!isImmersive && !shouldHideQuickCmdBar && (
        <footer
          id="slot-mid-bottom"
          className="workspace-footer relative z-10 overflow-hidden"
          style={{
            gridArea: "mid-bottom",
            height: effectiveFooterHeight,
            marginLeft: `calc(${openLeftPanelWidth}px + var(--workspace-inset) + 1px)`,
            marginRight: `calc(${openRightPanelWidth}px + var(--workspace-inset) + 1px)`,
            ...panelOpacityStyle,
          }}
        >
          <BottomSlot />
        </footer>
      )}

      {renderActivityPanel("right")}
      {/* 独立挂载，避免收起或切换侧栏模块时销毁已有面板。 */}
      {currentConfig[sftpSide].modules.includes(SFTP_MODULE_ID) && renderActivityPanel(sftpSide, SFTP_MODULE_ID)}
      {aiConfigured && aiSide && renderActivityPanel(aiSide, AI_MODULE_ID)}
    </>
  );
}
