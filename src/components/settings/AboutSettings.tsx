import { useEffect, useState } from "react";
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
import { checkForUpdate, getCurrentAppVersion } from "@/services/updateService";

type UpdateDownloadStatus = {
  downloading: boolean;
  progress: number | null;
  error: string | null;
  downloadedUrl: string | null;
};

/** 关于与更新设置 */
export function AboutSettings() {
  const { t } = useI18n();
  const [version, setVersion] = useState<string | null | undefined>(undefined);
  const [updateStatus, setUpdateStatus] = useState<Feedback | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [latestUpdateUrl, setLatestUpdateUrl] = useState<string | null>(null);
  const [latestUpdateSha256, setLatestUpdateSha256] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [downloadedUpdateUrl, setDownloadedUpdateUrl] = useState<string | null>(null);
  const [isUpdateConfirmationOpen, setIsUpdateConfirmationOpen] = useState(false);
  const [isInstalling, setIsInstalling] = useState(false);

  useEffect(() => {
    getCurrentAppVersion().then(setVersion);
    let disposed = false;
    let receivedDownloadEvent = false;
    let stopListening: (() => void) | undefined;

    void (async () => {
      const [stopProgressListener, stopErrorListener, stopCompleteListener] = await Promise.all([
        listen<{ progress: number }>("update-progress", (event) => {
          if (!disposed) {
            receivedDownloadEvent = true;
            setDownloadProgress(event.payload.progress);
          }
        }),
        listen<{ error: string }>("update-download-error", (event) => {
          if (!disposed) {
            receivedDownloadEvent = true;
            setDownloadProgress(null);
            setUpdateStatus({ type: "error", text: t("下载更新包失败：{error}", { error: event.payload.error }) });
          }
        }),
        listen<{ url: string }>("update-download-complete", (event) => {
          if (!disposed) {
            receivedDownloadEvent = true;
            setDownloadedUpdateUrl(event.payload.url);
            setDownloadProgress(null);
            setUpdateStatus({ type: "success", text: t("更新包已下载，可随时安装。") });
          }
        }),
      ]);

      if (disposed) {
        stopProgressListener();
        stopErrorListener();
        stopCompleteListener();
        return;
      }
      stopListening = () => {
        stopProgressListener();
        stopErrorListener();
        stopCompleteListener();
      };

      const status = await invoke<UpdateDownloadStatus>("get_update_download_status");
      if (disposed || receivedDownloadEvent) return;

      if (status.downloading) {
        setDownloadProgress((current) => Math.max(current ?? 0, status.progress ?? 0));
      } else if (status.error) {
        setUpdateStatus({ type: "error", text: t("下载更新包失败：{error}", { error: status.error }) });
      }
      setDownloadedUpdateUrl(status.downloadedUrl);
    })().catch((err) => {
      console.error("Failed to restore update download status", err);
    });

    return () => {
      disposed = true;
      stopListening?.();
    };
  }, [t]);

  const displayedVersion = version === undefined ? t("加载中...") : (version ?? t("未知"));
  const isUpdateDownloaded = latestUpdateUrl !== null && latestUpdateUrl === downloadedUpdateUrl;

  const checkUpdate = async () => {
    setIsChecking(true);
    setUpdateStatus({ type: "info", text: t("正在检查更新...") });
    setLatestUpdateUrl(null);
    setLatestUpdateSha256(null);
    setDownloadProgress(null);

    try {
      const result = await checkForUpdate();

      if (result.status === "unsupported") {
        setUpdateStatus({ type: "warning", text: t("暂不支持该平台更新") });
        return;
      }

      if (result.status === "available") {
        setUpdateStatus({
          type: downloadedUpdateUrl === result.downloadUrl ? "success" : "info",
          text: downloadedUpdateUrl === result.downloadUrl
            ? t("更新包已下载，可随时安装。")
            : t("发现新版本：{version}！", { version: result.latestVersion }),
        });
        setLatestUpdateUrl(result.downloadUrl);
        setLatestUpdateSha256(result.sha256 ?? null);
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

  const downloadUpdate = async (): Promise<boolean> => {
    const url = latestUpdateUrl;
    if (!url) return false;

    setDownloadProgress(0);
    setUpdateStatus({ type: "info", text: t("正在下载更新包...") });

    try {
      await invoke("download_update", {
        url,
        expectedSha256: latestUpdateSha256,
      });
      setDownloadedUpdateUrl(url);
      setDownloadProgress(null);
      setUpdateStatus({ type: "success", text: t("更新包已下载，可随时安装。") });
      return true;
    } catch (err) {
      setDownloadProgress(null);
      setUpdateStatus({ type: "error", text: t("下载更新包失败：{error}", { error: String(err) }) });
      return false;
    }
  };

  const startUpdate = async () => {
    setIsInstalling(true);

    if (!isUpdateDownloaded && !(await downloadUpdate())) {
      setIsInstalling(false);
      return;
    }

    try {
      await invoke(IS_ANDROID ? "install_android_update" : "install_update");
      if (IS_ANDROID) {
        setUpdateStatus({ type: "success", text: t("已打开 Android 系统安装界面。") });
        setIsInstalling(false);
      }
    } catch (err) {
      setUpdateStatus({ type: "error", text: t("安装更新失败：{error}", { error: String(err) }) });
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
                        {!isUpdateDownloaded && (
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
