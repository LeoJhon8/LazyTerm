import { HoverTooltip } from "@/components/ui/tooltip";
import { MoreHorizontal } from "lucide-react";
import { getModuleDisplayName, useI18n } from "@/i18n";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  getTitleBarActivities,
  useActivitySlotConfig,
  type TitleBarActivity,
} from "@/components/layout/activity-registry";
import { SFTP_MODULE_ID } from "@/config/default-slot-config";
import { useSlotConfigStore } from "@/store/slot-config";
import { useTabsStore } from "@/store/tabs";
import { useSettingsStore } from "@/store/settings";
import { cn } from "@/lib/utils";
import { isAiConfigured, useAiConfigStore } from "@/store/ai";
import { useSftpPanelStore } from "@/store/sftp-panel";

interface ActivityEntry extends TitleBarActivity {
  label: string;
  active: boolean;
}

export function TitleBarActivityNav() {
  const { locale, t } = useI18n();
  const currentConfig = useActivitySlotConfig();
  const {
    setActiveModule,
    setActiveAndExpand,
    toggleSlotCollapse,
  } = useSlotConfigStore();
  const setSftpVisibility = useSftpPanelStore((state) => state.setVisibility);
  const sftpTransferActive = useSftpPanelStore((state) => state.transferActive);
  const { focusSessionId, sessions } = useTabsStore();
  const viewMode = useSettingsStore((state) => state.viewMode);
  const aiConfigured = useAiConfigStore(isAiConfigured);
  const focusSession = sessions.find((session) => session.id === focusSessionId);
  const isRdpActive = focusSession?.type === "rdp" || focusSession?.type === "vnc";

  const { visibleActivities, overflowActivities } = getTitleBarActivities(currentConfig, aiConfigured, isRdpActive);

  if (visibleActivities.length === 0) {
    return null;
  }

  const describeActivity = (activity: TitleBarActivity): ActivityEntry => {
    const slot = currentConfig[activity.side];
    return {
      ...activity,
      label: activity.id === SFTP_MODULE_ID ? t("SFTP") : getModuleDisplayName(activity.id, locale),
      active: viewMode === "normal" && slot.activeModule === activity.id && !slot.collapsed,
    };
  };

  const handleEntryClick = (entry: ActivityEntry) => {
    if (entry.disabled) return;

    const slot = currentConfig[entry.side];
    if (viewMode === "focus") useSettingsStore.getState().setSettings({ viewMode: "normal" });

    if (entry.id === SFTP_MODULE_ID) {
      setSftpVisibility(entry.active ? "collapsed" : "expanded");
      return;
    }

    if (slot.activeModule === SFTP_MODULE_ID) {
      setActiveAndExpand(entry.side, entry.id);
      setSftpVisibility("inactive");
      return;
    }

    if (viewMode === "focus") {
      setActiveAndExpand(entry.side, entry.id);
      return;
    }

    if (slot.collapsed) {
      setActiveAndExpand(entry.side, entry.id);
    } else if (slot.activeModule === entry.id) {
      toggleSlotCollapse(entry.side);
    } else {
      setActiveModule(entry.side, entry.id);
    }
  };

  const visibleEntries = visibleActivities.map(describeActivity);
  const overflowEntries = overflowActivities.map(describeActivity);

  return (
    <nav className="window-titlebar__activity" aria-label={t("活动入口")}>
      {visibleEntries.map((entry) => (
        <HoverTooltip
          key={`${entry.side}-${entry.id}`}
          content={entry.active && !entry.disabled && entry.collapseLabel ? t(entry.collapseLabel) : entry.label}
        >
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              "window-titlebar__activity-button relative",
              entry.active && "window-titlebar__activity-button--active",
            )}
            disabled={entry.disabled}
            aria-label={entry.label}
            aria-pressed={entry.active}
            onClick={() => handleEntryClick(entry)}
          >
            {entry.icon}
            {entry.id === SFTP_MODULE_ID && sftpTransferActive && (
              <span className="absolute right-1 top-1 size-1.5 rounded-full bg-primary" aria-hidden="true" />
            )}
          </Button>
        </HoverTooltip>
      ))}

      {overflowEntries.length > 0 && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <HoverTooltip content={t("更多")}>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="window-titlebar__activity-button"
                aria-label={t("更多活动入口")}
              >
                <MoreHorizontal className="h-5 w-5" />
              </Button>
            </HoverTooltip>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="bottom" className="min-w-44">
            {overflowEntries.map((entry) => (
              <DropdownMenuItem
                key={`${entry.side}-${entry.id}`}
                disabled={entry.disabled}
                onClick={() => handleEntryClick(entry)}
              >
                <span className="mr-2 flex h-4 w-4 items-center justify-center [&_svg]:h-4 [&_svg]:w-4">
                  {entry.icon}
                </span>
                <span>{entry.label}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </nav>
  );
}
