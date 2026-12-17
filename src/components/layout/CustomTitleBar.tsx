import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Minus, Square, X, Settings } from "lucide-react";
import { useSettingsDialogStore } from "@/store/settings-dialog";
import { useI18n } from "@/i18n";
import { NotificationCenter } from "@/components/layout/NotificationCenter";
import { TitleBarActivityNav } from "@/components/layout/TitleBarActivityNav";
import { MoodButton } from "@/components/layout/MoodButton";
import { AppLogo } from "./AppLogo";

const appWindow = getCurrentWindow();

export function CustomTitleBar() {
  const { t } = useI18n();
  const openSettings = useSettingsDialogStore((s) => s.openSettings);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const syncMaximizedState = async () => {
      try {
        const maximized = await appWindow.isMaximized();
        if (!cancelled) {
          setIsMaximized(maximized);
        }
      } catch {
        // no-op: window state sync failure should not block the UI
      }
    };

    syncMaximizedState();

    const unlistenResizedPromise = appWindow.onResized(() => {
      void syncMaximizedState();
    });

    return () => {
      cancelled = true;
      void unlistenResizedPromise.then((unlisten) => unlisten());
    };
  }, []);

  const handleToggleMaximize = async () => {
    await appWindow.toggleMaximize();
    setIsMaximized(await appWindow.isMaximized());
  };

  return (
    <header className="window-titlebar">
      <div
        className="window-titlebar__drag-region"
        onDoubleClick={() => {
          void handleToggleMaximize();
        }}
      >
        <div className="window-titlebar__brand">
          <div className="window-titlebar__logo" aria-hidden="true">
            <AppLogo className="window-titlebar__logo-img" />
          </div>
          <div className="window-titlebar__titles">
            <span className="window-titlebar__app-name">LazyTerm</span>
          </div>
          <MoodButton />
        </div>

        <TitleBarActivityNav />
      </div>

      <div className="window-titlebar__controls">
        <div className="window-titlebar__utility-group" role="group" aria-label={t("应用控制")}>
          <button
            type="button"
            className="window-titlebar__control window-titlebar__control--neutral"
            onClick={() => openSettings()}
            aria-label={t("设置")}
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
          <NotificationCenter />
        </div>
        <span className="window-titlebar__divider" aria-hidden="true" />
        <div className="window-titlebar__window-group" role="group" aria-label={t("窗口控制")}>
          <button
            type="button"
            className="window-titlebar__control window-titlebar__control--neutral"
            onClick={() => {
              void appWindow.minimize();
            }}
            aria-label={t("最小化")}
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            className="window-titlebar__control window-titlebar__control--neutral"
            onClick={() => {
              void handleToggleMaximize();
            }}
            aria-label={isMaximized ? t("还原") : t("最大化")}
          >
            {isMaximized ? <Copy className="h-3.5 w-3.5" /> : <Square className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            className="window-titlebar__control window-titlebar__control--danger"
            onClick={() => {
              void appWindow.close();
            }}
            aria-label={t("关闭")}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
