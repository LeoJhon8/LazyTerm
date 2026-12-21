import { useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle,
  Info,
  Trash2,
  UploadCloud,
  XCircle,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  type NotificationItem,
  type NotificationSource,
  type NotificationType,
  useNotificationsStore,
} from "@/store/notifications";
import { useSettingsDialogStore } from "@/store/settings-dialog";
import { getAllLeaves } from "@/lib/pane-utils";
import { usePanesStore } from "@/store/panes";
import { useTabsStore } from "@/store/tabs";
import { feedbackTone } from "@/components/ui/feedback";
import { cn } from "@/lib/utils";
import { useI18n, type AppLocale, type TranslationKey } from "@/i18n";

const typeConfig: Record<NotificationType, { icon: typeof Info; className: string }> = {
  success: {
    icon: CheckCircle,
    className: cn(feedbackTone.success, "bg-success/10"),
  },
  error: {
    icon: XCircle,
    className: cn(feedbackTone.error, "bg-destructive/10"),
  },
  warning: {
    icon: AlertTriangle,
    className: cn(feedbackTone.warning, "bg-warning/10"),
  },
  info: {
    icon: Info,
    className: "text-primary bg-primary/10",
  },
};

const sourceLabelKeys: Record<NotificationSource, TranslationKey | null> = {
  sftp: null,
  terminal: "终端",
  system: "系统",
};

const sourceFallbackLabels: Record<NotificationSource, string> = {
  sftp: "SFTP",
  terminal: "Terminal",
  system: "System",
};

type Translate = (key: TranslationKey, values?: Record<string, string | number>) => string;

function formatNotificationTime(timestamp: number, locale: AppLocale, t: Translate) {
  const deltaSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));

  if (deltaSeconds < 60) return t("刚刚");

  const deltaMinutes = Math.floor(deltaSeconds / 60);
  if (deltaMinutes < 60) return t("{count} 分钟前", { count: deltaMinutes });

  const deltaHours = Math.floor(deltaMinutes / 60);
  if (deltaHours < 24) return t("{count} 小时前", { count: deltaHours });

  return new Intl.DateTimeFormat(locale, {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(timestamp));
}

function NotificationIcon({ item }: { item: NotificationItem }) {
  const Icon = item.source === "sftp" ? UploadCloud : typeConfig[item.type].icon;

  return (
    <span
      className={cn(
        "mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md",
        typeConfig[item.type].className,
      )}
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}

function NotificationRow({ item, onClose }: { item: NotificationItem; onClose: () => void }) {
  const { locale, t } = useI18n();
  const markAsRead = useNotificationsStore((state) => state.markAsRead);
  const openSettings = useSettingsDialogStore((state) => state.openSettings);

  const handleClick = () => {
    markAsRead(item.id);

    if (item.target?.type === "settings") {
      openSettings(item.target.tab);
      onClose();
      return;
    }

    if (item.target?.type === "session") {
      const targetSessionId = item.target.sessionId;
      const panesState = usePanesStore.getState();
      const targetWorkspace = Object.entries(panesState.workspaces).find(([, workspace]) =>
        getAllLeaves(workspace.rootNode).some((leaf) => leaf.sessionId === targetSessionId)
      );
      const targetPane = targetWorkspace
        ? getAllLeaves(targetWorkspace[1].rootNode).find((leaf) => leaf.sessionId === targetSessionId)
        : undefined;

      if (targetWorkspace && targetPane) {
        useTabsStore.getState().setActiveTabId(targetWorkspace[0]);
        panesState.focusPane(targetPane.id);
        onClose();
        window.requestAnimationFrame(() => {
          window.dispatchEvent(new Event("lazy-term-focus"));
        });
      }
    }
  };

  return (
    <button
      type="button"
      className={cn(
        "flex w-full gap-3 rounded-md px-2.5 py-3 text-left transition-colors hover:bg-list-hover focus-visible:outline-none focus-visible:ring-focus focus-visible:ring-inset focus-visible:ring-ring",
        !item.read && "bg-primary/8",
      )}
      onClick={handleClick}
    >
      <NotificationIcon item={item} />
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex items-center gap-2">
          <span title={item.title} className={cn("truncate text-sm font-medium", item.type === "error" ? feedbackTone.error : "text-foreground")}>{item.title}</span>
          {!item.read && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
        </span>
        {item.message && (
          <span className="block truncate text-xs text-muted-foreground" title={item.message}>{item.message}</span>
        )}
        {item.details && item.details.length > 0 && (
          <span className="block max-h-12 space-y-0.5 overflow-hidden text-xs text-muted-foreground">
            {item.details.slice(0, 3).map((detail) => (
              <span key={detail} title={detail} className="block truncate">
                {detail}
              </span>
            ))}
          </span>
        )}
        <span className="flex items-center justify-between gap-3 text-2xs text-muted-foreground">
          <span>{sourceLabelKeys[item.source] ? t(sourceLabelKeys[item.source]!) : sourceFallbackLabels[item.source]}</span>
          <span>{formatNotificationTime(item.createdAt, locale, t)}</span>
        </span>
      </span>
    </button>
  );
}

export function NotificationCenter() {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const notifications = useNotificationsStore((state) => state.notifications);
  const markAllAsRead = useNotificationsStore((state) => state.markAllAsRead);
  const clearNotifications = useNotificationsStore((state) => state.clearNotifications);

  const unreadCount = notifications.filter((item) => !item.read).length;
  const visibleUnreadCount = unreadCount > 99 ? "99+" : String(unreadCount);

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="window-titlebar__control window-titlebar__control--neutral relative"
          aria-label={unreadCount > 0 ? t("通知，{count} 条未读", { count: unreadCount }) : t("通知")}
        >
          <Bell className="h-3.5 w-3.5" />
          {unreadCount > 0 && (
            <span className="absolute right-2 top-1.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-3xs leading-4 text-destructive-foreground">
              {visibleUnreadCount}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-[360px] max-w-[calc(100vw-1rem)] p-0">
        <div className="flex items-center justify-between border-b border-border/60 bg-muted/20 px-3 py-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-foreground">{t("通知中心")}</div>
            {unreadCount > 0 && (
              <div className="text-xs text-muted-foreground">{t("{count} 条未读通知", { count: unreadCount })}</div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:enabled:bg-tool-hover hover:enabled:text-foreground focus-visible:outline-none focus-visible:ring-focus focus-visible:ring-ring disabled:opacity-disabled"
              onClick={markAllAsRead}
              disabled={unreadCount === 0}
              aria-label={t("全部标记已读")}
            >
              <CheckCheck className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:enabled:bg-tool-hover hover:enabled:text-foreground focus-visible:outline-none focus-visible:ring-focus focus-visible:ring-ring disabled:opacity-disabled"
              onClick={clearNotifications}
              disabled={notifications.length === 0}
              aria-label={t("清空通知")}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-1.5">
          {notifications.length > 0 ? (
            <div className="space-y-1">
              {notifications.map((item) => (
                <NotificationRow key={item.id} item={item} onClose={() => setOpen(false)} />
              ))}
            </div>
          ) : (
            <div className="module-empty-state min-h-36">
              <Bell className="h-9 w-9 rounded-lg bg-muted/50 p-2" aria-hidden="true" />
              <p>{t("暂无通知")}</p>
            </div>
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
