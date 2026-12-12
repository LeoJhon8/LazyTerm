import { useMemo, type ComponentType, type ReactNode } from "react";
import { Bot, Folder, FolderSync, History } from "lucide-react";
import { SessionModule } from "@/components/modules/SessionModule";
import { HistoryModule } from "@/components/modules/HistoryModule";
import { AiModule } from "@/components/modules/AiModule";
import { SftpSidebar } from "@/components/layout/SftpSidebar";
import { getSftpPanelSide, SFTP_MODULE_ID, type SlotConfig } from "@/config/default-slot-config";
import type { TranslationKey } from "@/i18n";
import { useSlotConfigStore } from "@/store/slot-config";
import { useSftpPanelStore } from "@/store/sftp-panel";

const VISIBLE_ACTIVITY_LIMIT = 4;

export interface ActivityModuleDefinition {
  id: string;
  component: ComponentType;
  icon: ReactNode;
  priority: number;
  collapseLabel?: TranslationKey;
}

export interface TitleBarActivity extends ActivityModuleDefinition {
  side: "left" | "right";
  disabled: boolean;
}

export const ACTIVITY_MODULES: Record<string, ActivityModuleDefinition> = {
  SessionModule: {
    id: "SessionModule",
    component: SessionModule,
    icon: <Folder className="h-5 w-5" />,
    priority: 10,
    collapseLabel: "收起会话",
  },
  HistoryModule: {
    id: "HistoryModule",
    component: HistoryModule,
    icon: <History className="h-5 w-5" />,
    priority: 20,
    collapseLabel: "收起历史命令",
  },
  AiModule: {
    id: "AiModule",
    component: AiModule,
    icon: <Bot className="h-5 w-5" />,
    priority: 30,
    collapseLabel: "收起 AI 助手",
  },
  [SFTP_MODULE_ID]: {
    id: SFTP_MODULE_ID,
    component: SftpSidebar,
    icon: <FolderSync className="h-5 w-5" />,
    priority: 40,
  },
};

// Only the SFTP panel side is saved. The activity appears once a target is selected.
export function useActivitySlotConfig(): SlotConfig {
  const config = useSlotConfigStore((state) => state.currentConfig);
  const hasSftpTarget = useSftpPanelStore((state) => state.targetNode !== null);
  const sftpVisibility = useSftpPanelStore((state) => state.visibility);
  return useMemo(() => {
    if (!hasSftpTarget) return config;
    const side = getSftpPanelSide(config);
    const slot = config[side];
    return {
      ...config,
      [side]: {
        modules: [...slot.modules, SFTP_MODULE_ID],
        activeModule: sftpVisibility === "inactive" ? slot.activeModule : SFTP_MODULE_ID,
        collapsed: sftpVisibility === "inactive" ? slot.collapsed : sftpVisibility === "collapsed",
      },
    };
  }, [config, hasSftpTarget, sftpVisibility]);
}

export function getValidActivityModules(
  modules: string[],
  aiConfigured: boolean,
): ActivityModuleDefinition[] {
  return modules
    .map((id) => ACTIVITY_MODULES[id])
    .filter((definition): definition is ActivityModuleDefinition => (
      Boolean(definition) && (definition?.id !== "AiModule" || aiConfigured)
    ))
    .sort((a, b) => a.priority - b.priority);
}

export function countValidModules(modules: string[], aiConfigured: boolean): number {
  return getValidActivityModules(modules, aiConfigured).length;
}

export function getTitleBarActivities(slotConfig: SlotConfig, aiConfigured: boolean, isRdpActive: boolean) {
  const activities: TitleBarActivity[] = (["left", "right"] as const).flatMap((side) => (
    getValidActivityModules(slotConfig[side].modules, aiConfigured).map((module) => ({
      ...module,
      side,
      disabled: isRdpActive && module.id === "HistoryModule",
    }))
  ));

  return {
    visibleActivities: activities.slice(0, VISIBLE_ACTIVITY_LIMIT),
    overflowActivities: activities.slice(VISIBLE_ACTIVITY_LIMIT),
  };
}
