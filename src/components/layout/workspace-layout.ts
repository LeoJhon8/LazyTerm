import { countValidModules, getValidActivityModules } from "@/components/layout/activity-registry";
import type { SlotConfig } from "@/config/default-slot-config";
import type { QuickCommandDisplayMode } from "@/store/settings";
import type { TerminalSession } from "@/store/tabs";

export interface WorkspaceLayoutMetrics {
  isRdpActive: boolean;
  shouldHideQuickCmdBar: boolean;
  effectiveBottomPanelHeight: number;
  effectiveBottomRowHeight: number;
  hideLeft: boolean;
  hideRight: boolean;
  openLeftPanelWidth: number;
  openRightPanelWidth: number;
}

export function computeWorkspaceLayout(params: {
  slotConfig: SlotConfig;
  aiConfigured: boolean;
  focusSession: TerminalSession | null | undefined;
  isImmersive: boolean;
  isFocus: boolean;
  leftPanelWidth: number;
  rightPanelWidth: number;
  bottomPanelHeight: number;
  bottomPanelCollapsed: boolean;
  quickCommandDisplayMode: QuickCommandDisplayMode;
}): WorkspaceLayoutMetrics {
  const {
    slotConfig,
    aiConfigured,
    focusSession,
    isImmersive,
    isFocus,
    leftPanelWidth,
    rightPanelWidth,
    bottomPanelHeight,
    bottomPanelCollapsed,
    quickCommandDisplayMode,
  } = params;

  const isRdpActive = focusSession?.type === "rdp" || focusSession?.type === "vnc";
  const shouldHideQuickCmdBar = !slotConfig.quickCmdBarEnabled || isRdpActive || isFocus;
  const effectiveBottomPanelHeight = quickCommandDisplayMode === "panel"
    ? Math.max(112, bottomPanelHeight * 3)
    : Math.round(bottomPanelHeight * 0.7);
  const effectiveBottomRowHeight = shouldHideQuickCmdBar || bottomPanelCollapsed
    ? 0
    : effectiveBottomPanelHeight;

  const leftValidCount = countValidModules(slotConfig.left.modules, aiConfigured);
  const rightValidCount = countValidModules(slotConfig.right.modules, aiConfigured);
  const hideLeft = isImmersive || isFocus || leftValidCount === 0;
  const hideRight = isImmersive || isFocus || rightValidCount === 0;

  const getActivityPanelWidth = (side: "left" | "right") => {
    const slot = slotConfig[side];
    const hidden = side === "left" ? hideLeft : hideRight;
    const activeDefinition = getValidActivityModules([slot.activeModule], aiConfigured)[0];

    if (hidden || slot.collapsed || !activeDefinition) {
      return 0;
    }

    return side === "left" ? leftPanelWidth : rightPanelWidth;
  };

  return {
    isRdpActive,
    shouldHideQuickCmdBar,
    effectiveBottomPanelHeight,
    effectiveBottomRowHeight,
    hideLeft,
    hideRight,
    openLeftPanelWidth: getActivityPanelWidth("left"),
    openRightPanelWidth: getActivityPanelWidth("right"),
  };
}
