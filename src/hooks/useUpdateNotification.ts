import { appStorage } from '@/services/appStorage';
import { useEffect } from "react";
import { useAppProxyStore } from "@/store/app-proxy";
import { useCredentialsStore } from "@/store/credentials";
import { useSshProfilesStore } from "@/store/ssh-profiles";
import { IS_UPDATE_SUPPORTED } from "@/config/update-config";
import {
  checkForUpdate,
  type AvailableUpdateResult,
} from "@/services/updateService";
import { useNotificationsStore } from "@/store/notifications";

const STARTUP_UPDATE_CHECK_DELAY_MS = 30_000;
const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const LAST_UPDATE_CHECK_AT_KEY = "lazy-term-last-update-check-at";
const LAST_NOTIFIED_UPDATE_VERSION_KEY = "lazy-term-last-notified-update-version";

export function notifyUpdateAvailable(update: AvailableUpdateResult) {
  const notificationId = `update-available-${update.latestVersion}`;
  const notificationsStore = useNotificationsStore.getState();

  if (notificationsStore.notifications.some((item) => item.id === notificationId)) {
    return;
  }

  notificationsStore.addNotification({
    id: notificationId,
    type: "info",
    source: "system",
    title: "发现新版本",
    message: `LazyTerm ${update.latestVersion} 已可用，点击查看更新`,
    details: [
      `当前版本：${update.currentVersion}`,
      `最新版本：${update.latestVersion}`,
    ],
    target: {
      type: "settings",
      tab: "about",
    },
  });

  appStorage.setItem(LAST_NOTIFIED_UPDATE_VERSION_KEY, update.latestVersion);
}

export function useUpdateNotification() {
  useEffect(() => {
    if (!IS_UPDATE_SUPPORTED) {
      return;
    }

    let waiting = false;
    let disposed = false;
    const run = async () => {
      if (disposed || !waiting) return;
      const prefs = useAppProxyStore.getState();
      const choice = prefs.updates === "inherit" ? prefs.default : prefs.updates;
      const proxy = useSshProfilesStore.getState().proxies.find((p) => choice === `proxy:${p.id}`);
      if (proxy && proxy.kind !== "jump" && proxy.credentialId && useCredentialsStore.getState().status !== "unlocked") {
        return;
      }
      waiting = false;
      unsubscribe();
      try {
        const lastCheckAt = Number(appStorage.getItem(LAST_UPDATE_CHECK_AT_KEY) ?? "0");
        if (Number.isFinite(lastCheckAt) && Date.now() - lastCheckAt < UPDATE_CHECK_INTERVAL_MS) return;
        const result = await checkForUpdate(() => {
          appStorage.setItem(LAST_UPDATE_CHECK_AT_KEY, String(Date.now()));
        });

        if (result.status !== "available") {
          return;
        }

        const lastNotifiedVersion = appStorage.getItem(LAST_NOTIFIED_UPDATE_VERSION_KEY);

        if (lastNotifiedVersion === result.latestVersion) {
          return;
        }

        notifyUpdateAvailable(result);
      } catch {
        // 启动检查保持静默，避免网络异常打断正常使用。
      }
    };
    const subscriptions: Array<() => void> = [];
    const unsubscribe = () => subscriptions.splice(0).forEach((stop) => stop());
    const timer = window.setTimeout(() => {
      waiting = true;
      subscriptions.push(useCredentialsStore.subscribe(run), useAppProxyStore.subscribe(run), useSshProfilesStore.subscribe(run));
      void run();
    }, STARTUP_UPDATE_CHECK_DELAY_MS);

    return () => {
      disposed = true;
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);
}
