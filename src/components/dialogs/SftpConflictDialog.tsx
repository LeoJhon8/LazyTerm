import { useState } from "react";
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
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { respondToTransferConflict, useSftpPrompts, type SftpPrompt } from "@/store/sftp-transfer";

function TransferConflictPrompt({ request }: { request: SftpPrompt }) {
  const { t } = useI18n();
  const uploading = request.kind === "upload";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const choose = async (choice: "overwrite" | "skip" | "stop") => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await respondToTransferConflict(request, choice);
    } catch {
      setError(true);
      setBusy(false);
    }
  };

  return (
    <AlertDialog open>
      <AlertDialogContent onEscapeKeyDown={(event) => {
        event.preventDefault();
        void choose("skip");
      }}>
        <AlertDialogHeader>
          <AlertDialogTitle>{uploading ? t("远端已有同名文件") : t("本地已有同名文件")}</AlertDialogTitle>
          <AlertDialogDescription>
            {uploading
              ? t("覆盖会用本地文件替换远端文件的内容。跳过会保留远端文件并继续上传。")
              : request.localSymlink
              ? t("覆盖会将本地符号链接替换为下载的文件，链接指向的文件保持不变。")
              : t("覆盖会用下载的文件替换本地文件。跳过会保留本地文件并继续下载。")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <dl className="grid min-w-0 gap-1.5 text-sm">
          <dt className="text-xs text-muted-foreground">{t("远端文件（{host}）", { host: request.host })}</dt>
          <dd className="break-all font-mono text-xs">{request.remotePath}</dd>
          <dt className="mt-2 text-xs text-muted-foreground">{t("本地文件")}</dt>
          <dd className="break-all font-mono text-xs">{request.localPath}</dd>
        </dl>
        {error && <p role="alert" className="text-sm text-destructive">{t("无法提交选择，请重试。")}</p>}
        <AlertDialogFooter>
          <Button variant="ghost" className="sm:mr-auto" disabled={busy} onClick={() => void choose("stop")}>
            {uploading ? t("停止上传") : t("停止下载")}
          </Button>
          <AlertDialogCancel disabled={busy} onClick={() => void choose("skip")}>{t("跳过")}</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={() => void choose("overwrite")}>
            {t("覆盖")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SftpConflictDialog() {
  const request = useSftpPrompts((state) => state.requests[0]);
  return request ? <TransferConflictPrompt key={request.requestId} request={request} /> : null;
}
