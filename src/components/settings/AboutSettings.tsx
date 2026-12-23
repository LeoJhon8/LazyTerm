import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { CloudDownload, Download, RefreshCw } from "lucide-react";
import { AppLogo } from "@/components/layout/AppLogo";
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
import { FeedbackText, type Feedback } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { IS_UPDATE_SUPPORTED } from "@/config/update-config";
import { useI18n } from "@/i18n";
import { notifyUpdateAvailable } from "@/hooks/useUpdateNotification";
import { IS_ANDROID } from "@/lib/platform";
import { appRequestError, resolveAppRoute } from "@/services/appProxy";
import { checkForUpdate, getCurrentAppVersion } from "@/services/updateService";

type UpdateDownloadStatus = {
  revision: number;
  downloading: boolean;
  downloadId: string | null;
  progress: number | null;
  error: string | null;
  downloadedUrl: string | null;
};

// A reopened About page can cancel the preceding instance's pending auto-install.
let cancelledDownloadId: string | null = null;

/** 关于与更新设置 */
export function AboutSettings() {
  const { t } = useI18n();
  const [version, setVersion] = useState<string | null | undefined>(undefined);
  const [updateStatus, setUpdateStatus] = useState<Feedback | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [latestUpdateUrl, setLatestUpdateUrl] = useState<string | null>(null);
  const [download, setDownload] = useState<UpdateDownloadStatus | null>(null);
  const current = useRef<UpdateDownloadStatus | null>(null);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [isUpdateConfirmationOpen, setIsUpdateConfirmationOpen] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);
  const [retryDownloadId, setRetryDownloadId] = useState<string | null>(null);

  const downloadId = download?.downloading ? download.downloadId : null;
  const downloadProgress = download?.progress ?? (starting ? 0 : null);
  const isUpdateDownloaded = latestUpdateUrl !== null && download?.downloadedUrl === latestUpdateUrl;

  const applyStatus = useCallback((status: UpdateDownloadStatus, restoring = false) => {
    // Events, the initial snapshot and IPC replies can arrive out of order.
    if (status.revision <= (current.current?.revision ?? 0)) return;
    const previous = current.current;
    current.current = status;
    setDownload(status);
    setStarting(false);
    if (!status.downloading || previous?.downloadId !== status.downloadId) setCancelling(false);
    if (status.error === "APP_UPDATE_RETRY") {
      setUpdateStatus({ type: "error", text: appRequestError(status.error) });
    } else if (status.error) {
      setUpdateStatus(status.error === "APP_DOWNLOAD_CANCELLED"
        ? { type: "info", text: t("已取消下载") }
        : { type: "error", text: t("下载更新包失败：{error}", { error: appRequestError(status.error) }) });
    } else if (status.downloadedUrl && !restoring) {
      setUpdateStatus({ type: "success", text: t("更新包已下载，可随时安装。") });
    }
  }, [t]);

  const cancelDownload = async () => {
    if (!downloadId || cancelling) return;
    // Record the click before IPC, even if completion is already on its way.
    cancelledDownloadId = downloadId;
    setCancelling(true);
    try {
      const accepted = await invoke<boolean>("cancel_update_download", { id: downloadId });
      if (!accepted) {
        applyStatus(await invoke<UpdateDownloadStatus>("get_update_download_status"));
      }
    } catch {
      if (current.current?.downloadId !== downloadId || !current.current.downloading) return;
      setCancelling(false);
      setUpdateStatus({ type: "error", text: t("无法取消下载，请重试。") });
    }
  };

  useEffect(() => {
    getCurrentAppVersion().then(setVersion);
    let disposed = false;
    let stopListening: (() => void) | undefined;

    void (async () => {
      const stop = await listen<UpdateDownloadStatus>("update-download-status", (event) => {
        if (!disposed) applyStatus(event.payload);
      });
      if (disposed) return stop();
      stopListening = stop;
      const status = await invoke<UpdateDownloadStatus>("get_update_download_status");
      if (!disposed) applyStatus(status, true);
    })().catch((err) => {
      console.error("Failed to restore update download status", err);
    });

    return () => {
      disposed = true;
      stopListening?.();
    };
  }, [applyStatus]);

  const displayedVersion = version === undefined ? t("加载中...") : (version ?? t("未知"));

  const checkUpdate = async () => {
    const previous = current.current;
    setIsChecking(true);
    setUpdateStatus({ type: "info", text: t("正在检查更新...") });
    setLatestUpdateUrl(null);

    try {
      const result = await checkForUpdate();

      if (result.status === "unsupported") {
        setUpdateStatus({ type: "warning", text: t("暂不支持该平台更新") });
        return;
      }

      if (result.status === "available") {
        let accessError = false;
        if (current.current?.downloadedUrl === result.downloadUrl) {
          // The OS can evict the cached file while About remains open.
          const snapshot = await invoke<UpdateDownloadStatus>("get_update_download_status");
          accessError = snapshot.error === "APP_UPDATE_RETRY";
          applyStatus(snapshot, true);
        }
        const cached = current.current;
        if (accessError) {
          setUpdateStatus({ type: "error", text: appRequestError("APP_UPDATE_RETRY") });
        } else if (cached?.downloadedUrl === result.downloadUrl) {
          setUpdateStatus({ type: "success", text: t("更新包已下载，可随时安装。") });
        } else if (previous?.downloadedUrl === result.downloadUrl
          && (cached?.error === "APP_APK_CHECKSUM" || cached?.error === "APP_UPDATE_INVALID")) {
          setUpdateStatus({ type: "error", text: appRequestError(cached.error) });
        } else {
          setUpdateStatus({ type: "info", text: t("发现新版本：{version}！", { version: result.latestVersion }) });
        }
        setLatestUpdateUrl(result.downloadUrl);
        notifyUpdateAvailable(result);
        return;
      }

      setUpdateStatus({ type: "success", text: t("已是最新版本（{version}）", { version: displayedVersion }) });
    } catch (err: unknown) {
      setUpdateStatus({ type: "error", text: t("检查更新失败：{error}", { error: err instanceof Error ? err.message : String(err) }) });
    } finally {
      setIsChecking(false);
    }
  };

  const downloadUpdate = async (): Promise<UpdateDownloadStatus | null> => {
    const url = latestUpdateUrl;
    if (!url) return null;

    setStarting(true);
    setCancelling(false);
    setUpdateStatus({ type: "info", text: t("正在下载更新包...") });
    try {
      const status = await invoke<UpdateDownloadStatus>("download_update", {
        url,
        route: resolveAppRoute("updates"),
      });
      applyStatus(status);
      if (status.revision !== current.current?.revision || status.downloadedUrl !== url) return null;
      return status;
    } catch (err) {
      setStarting(false);
      setUpdateStatus({ type: "error", text: t("下载更新包失败：{error}", { error: appRequestError(err) }) });
      return null;
    }
  };

  const startUpdate = async () => {
    const url = latestUpdateUrl;
    if (!url) return;
    setIsInstalling(true);
    let installingId: string | null = null;
    try {
      const ready = isUpdateDownloaded ? download : await downloadUpdate();
      if (!ready?.downloadId || (!isUpdateDownloaded && ready.downloadId === cancelledDownloadId)) return;
      installingId = ready.downloadId;
      await invoke(IS_ANDROID ? "install_android_update" : "install_update", {
        id: ready.downloadId,
        url,
      });
      if (IS_ANDROID) setUpdateStatus({ type: "success", text: t("已打开 Android 系统安装界面。") });
    } catch (err) {
      if (err === "APP_DMG_VERIFY" || err === "APP_DMG_OPEN" || (IS_ANDROID && err === "APP_UPDATE_RETRY")) {
        setRetryDownloadId(installingId);
      }
      if (err === "APP_UPDATE_INVALID" || err === "APP_APK_CHECKSUM") {
        const status = await invoke<UpdateDownloadStatus>("get_update_download_status").catch(() => null);
        if (status) applyStatus(status);
      }
      setUpdateStatus({ type: "error", text: t("安装更新失败：{error}", { error: appRequestError(err) }) });
    } finally {
      setIsInstalling(false);
    }
  };

  return (
    <>
      <div className="flex flex-col h-full relative">
        <div className="flex flex-col gap-6">
          {/* 关于 */}
          <div className="flex flex-col gap-2">
            <h3 className="settings-heading">{t("关于")}</h3>
            <div className="settings-section overflow-hidden divide-y">
              <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div>
                  <div className="app-brand text-base font-semibold">
                    <AppLogo variant="about" />
                    LazyTerm
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">{t("当前版本：{version}", { version: displayedVersion })}</div>
                </div>
                <Button onClick={checkUpdate} disabled={isChecking || downloadProgress !== null || isInstalling || !IS_UPDATE_SUPPORTED} variant="outline" size="sm" className="h-8 px-3">
                  {isChecking ? <RefreshCw className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <CloudDownload className="h-3.5 w-3.5 mr-1.5" />}
                  {!IS_UPDATE_SUPPORTED ? t("暂不支持该平台更新") : t("检查更新")}
                </Button>
              </div>

              {(updateStatus || downloadProgress !== null) && (
                <div className="px-4 py-3">
                  <div className="space-y-3 text-sm text-foreground">
                    {updateStatus && <FeedbackText className="leading-relaxed" result={updateStatus} />}
                    {latestUpdateUrl && downloadProgress === null && (
                      <div className="flex flex-wrap gap-2">
                        {(!isUpdateDownloaded || (retryDownloadId && retryDownloadId === download?.downloadId)) && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 bg-background/50"
                            disabled={isInstalling}
                            onClick={() => void downloadUpdate()}
                          >
                            <Download className="h-3.5 w-3.5 mr-1.5" />
                            {t("下载更新包")}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          className="h-8"
                          disabled={isInstalling}
                          onClick={() => setIsUpdateConfirmationOpen(true)}
                        >
                          {t("立即更新")}
                        </Button>
                      </div>
                    )}
                    {downloadProgress !== null && (
                      <div className="space-y-1.5">
                        <div className="settings-row flex flex-wrap items-center justify-between gap-3 text-xs font-medium">
                          <span className="animate-pulse">{t("正在下载更新包...")}</span>
                          <span className="font-mono">{downloadProgress.toFixed(1)}%</span>
                          <Button variant="outline" size="sm" disabled={!downloadId || cancelling} onClick={() => void cancelDownload()}>
                            {t(cancelling ? "正在取消下载…" : "取消下载")}
                          </Button>
                        </div>
                        <div className="w-full bg-background/50 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="progress-fill bg-primary h-full transition-all duration-300 ease-out rounded-full"
                            style={{ width: `${downloadProgress}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <AlertDialog open={isUpdateConfirmationOpen} onOpenChange={setIsUpdateConfirmationOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("确认更新 LazyTerm？")}</AlertDialogTitle>
            <AlertDialogDescription>
              {IS_ANDROID
                ? (isUpdateDownloaded
                    ? t("将打开 Android 安装界面，请确认安装。")
                    : t("下载完成后将打开 Android 安装界面，请确认安装。"))
                : (isUpdateDownloaded
                    ? t("安装会关闭 LazyTerm 并断开所有会话。")
                    : t("下载完成后，LazyTerm 将关闭并安装更新。所有会话将断开。"))}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void startUpdate()}>
              {isUpdateDownloaded ? t("关闭并更新") : t("下载并更新")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
