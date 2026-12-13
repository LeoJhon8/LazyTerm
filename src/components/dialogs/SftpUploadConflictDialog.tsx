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
import { respondToUploadConflict, useSftpUploadPrompts, type SftpUploadPrompt } from "@/store/sftp-upload";

function UploadConflictPrompt({ request }: { request: SftpUploadPrompt }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const choose = async (choice: "overwrite" | "skip" | "stop") => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      await respondToUploadConflict(request, choice);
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
          <AlertDialogTitle>{t("远端已有同名文件")}</AlertDialogTitle>
          <AlertDialogDescription>
            {t("覆盖会用本地文件替换远端文件的内容。跳过会保留远端文件并继续上传。")}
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
            {t("停止上传")}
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

export function SftpUploadConflictDialog() {
  const request = useSftpUploadPrompts((state) => state.requests[0]);
  return request ? <UploadConflictPrompt key={request.requestId} request={request} /> : null;
}
