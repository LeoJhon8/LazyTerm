import { useState } from "react";
import { type Feedback } from "@/components/ui/feedback";
import { useI18n } from "@/i18n";
import { getErrorMessage } from "@/lib/errorUtils";
import { useNotificationsStore } from "@/store/notifications";
import { useSftpPanelStore } from "@/store/sftp-panel";
import { cancelTransfer, runTransfer, type TransferItems } from "@/store/sftp-transfer";

interface TransferState {
  kind: "upload" | "download";
  id: string;
  fileName: string;
  transferred: number;
  total: number;
  stopping: boolean;
}

export function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const size = value / 1024 ** index;
  return `${size.toFixed(index === 0 || size >= 100 ? 0 : size >= 10 ? 1 : 2)} ${units[index]}`;
}

export function useSftpTransfer() {
  const { t } = useI18n();
  const [transfer, setTransfer] = useState<TransferState | null>(null);
  const [message, setMessage] = useState<Feedback | null>(null);

  const startTransfer = async (sessionId: string, host: string, name: string, items: TransferItems) => {
    const panel = useSftpPanelStore.getState();
    if (panel.transferActive) return null;
    const { addNotification, updateNotification } = useNotificationsStore.getState();
    const transferId = crypto.randomUUID();
    const upload = items.kind === "upload";
    const notificationId = addNotification({
      type: "info",
      source: "sftp",
      title: upload ? t("SFTP 上传中") : t("SFTP 下载中"),
      message: name,
      details: upload ? items.files.slice(0, 20).map((file) => file.remote_path) : items.remotePaths,
    });
    setTransfer({ kind: items.kind, id: transferId, fileName: "", transferred: 0, total: upload ? items.total : 0, stopping: false });
    panel.setTransferActive(true);
    setMessage(null);
    try {
      const result = await runTransfer({ transferId, sessionId, host }, items, (progress) => {
        const { fileName, fileTransferred, fileSize, overallTransferred, overallTotal } = progress;
        setTransfer((current) => current?.id === transferId
          ? { ...current, fileName, transferred: overallTransferred, total: overallTotal }
          : current);
        updateNotification(notificationId, {
          message: `${name} · ${formatBytes(overallTransferred)} / ${formatBytes(overallTotal)}`,
          details: [`${fileName} · ${formatBytes(fileTransferred)} / ${formatBytes(fileSize)}`],
          read: false,
        });
      });
      const { completed, skipped } = result;
      const title = upload
        ? skipped ? t("已上传 {uploaded} 个文件，跳过 {skipped} 个文件", { uploaded: completed, skipped }) : t("上传完成")
        : skipped ? t("已下载 {downloaded} 个文件，跳过 {skipped} 个文件", { downloaded: completed, skipped }) : t("下载完成");
      updateNotification(notificationId, {
        type: skipped ? "info" : "success",
        title,
        message: upload ? name : items.localDir,
        details: result.paths.slice(0, 20),
        read: false,
      });
      setMessage({ type: skipped ? "info" : "success", text: title });
      return { title, skipped };
    } catch (error) {
      const cancelled = error === "SFTP_TRANSFER_CANCELLED";
      const title = cancelled
        ? upload ? t("已取消上传") : t("已取消下载")
        : upload ? t("上传失败") : t("下载失败");
      let detail = getErrorMessage(error);
      const changed = "SFTP_DOWNLOAD_TARGET_CHANGED:";
      const permissions = "SFTP_DOWNLOAD_PERMISSIONS_FAILED:";
      if (detail === "SFTP_CONFLICT_TIMEOUT") {
        detail = t("同名文件确认超时，传输已停止。");
      } else if (detail.startsWith(changed)) {
        detail = t("本地目标已变化，下载已停止，未覆盖 {path}。", { path: detail.slice(changed.length) });
      } else if (detail.startsWith(permissions)) {
        detail = t("无法保留本地文件权限，原文件未被覆盖。{detail}", { detail: detail.slice(permissions.length) });
      }
      setMessage({
        type: cancelled ? "warning" : "error",
        text: cancelled ? title : upload ? t("上传失败: {error}", { error: detail }) : t("下载失败: {error}", { error: detail }),
      });
      updateNotification(notificationId, {
        type: cancelled ? "warning" : "error",
        title,
        message: name,
        details: cancelled ? [] : [detail],
        read: false,
      });
      return null;
    } finally {
      setTransfer(null);
      panel.setTransferActive(false);
    }
  };

  const stopTransfer = async () => {
    if (!transfer || transfer.stopping) return;
    setTransfer({ ...transfer, stopping: true });
    try {
      await cancelTransfer(transfer.id);
    } catch (error) {
      setTransfer((current) => current?.id === transfer.id ? { ...current, stopping: false } : current);
      setMessage({ type: "error", text: t("无法停止传输：{error}", { error: getErrorMessage(error) }) });
    }
  };

  return { transfer, startTransfer, stopTransfer, message, setMessage };
}
