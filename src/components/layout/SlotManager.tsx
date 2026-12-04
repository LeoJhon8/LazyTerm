import { useEffect } from "react";
import { X } from "lucide-react";
import { useSettingsStore } from "@/store/settings";
import { useSlotConfigStore } from "@/store/slot-config";
import { Button } from "@/components/ui/button";
import { TopSlot } from "@/components/layout/TopSlot";
import { BottomSlot } from "@/components/layout/BottomSlot";
import { getTitleBarActivities, getValidActivityModules } from "@/components/layout/activity-registry";
import { computeWorkspaceLayout } from "@/components/layout/workspace-layout";
import { useI18n } from "@/i18n";
import { useTabsStore } from "@/store/tabs";
import { useViewMode } from "@/hooks/useViewMode";
import { ResizeHandle } from "@/components/layout/ResizeHandle";
import { cn } from "@/lib/utils";
import { isAiConfigured, useAiConfigStore } from "@/store/ai";

export function SlotManager() {
  const { t } = useI18n();
  const {
    leftPanelWidth,
    rightPanelWidth,
    topPanelHeight,
    bottomPanelHeight,
    topPanelCollapsed,
    bottomPanelCollapsed,
    uiOpacity,
    backgroundImageEnabled,
    backgroundImage,
    quickCommandDisplayMode,
  } = useSettingsStore();
  const { currentConfig, setSlotCollapsed } = useSlotConfigStore();
  const aiConfigured = useAiConfigStore(isAiConfigured);
  const { focusSessionId, sessions } = useTabsStore();
  const { isFocus } = useViewMode();
  const focusSession = sessions.find((session) => session.id === focusSessionId);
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
    isImmersive: false,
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
    if (!isRdpActive) return;

    for (const side of ["left", "right"] as const) {
      const slot = currentConfig[side];
      if (slot.activeModule === "HistoryModule" && !slot.collapsed) {
        setSlotCollapsed(side, true);
      }
    }
  }, [currentConfig, isRdpActive, setSlotCollapsed]);

  const renderActivityPanel = (side: "left" | "right") => {
    const slot = currentConfig[side];
    const activeDefinition = getValidActivityModules([slot.activeModule], aiConfigured)[0];
    const hidden = side === "left" ? hideLeft : hideRight;

    if (hidden || slot.collapsed || !activeDefinition) {
      return null;
    }

    const Component = activeDefinition.component;
    const width = side === "left" ? leftPanelWidth : rightPanelWidth;
    const showCloseButton = !visibleActivities.some((activity) => (
      activity.side === side && activity.id === activeDefinition.id && !activity.disabled
    ));

    return (
      <aside
        id={`slot-${side}`}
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
            onClick={() => setSlotCollapsed(side, true)}
          >
            <X className="h-4 w-4" />
          </Button>
        )}
        <Component />
        <ResizeHandle side={side} />
      </aside>
    );
  };

  return (
    <>
      {renderActivityPanel("left")}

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

      {!shouldHideQuickCmdBar && (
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
    </>
  );
}
