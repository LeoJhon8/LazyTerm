import { useId, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n";
import { isValidTmuxSessionName, TMUX_SESSION_NAME_MAX_LENGTH } from "@/lib/ssh-tmux";
import type { SshTmuxSessionAction } from "@/services/connection/sshTmuxSessions";
import { FormField } from "./connection-forms";

export type SshTmuxDialogRequest = { type: "create" } | { type: "delete"; name: string };

export function SshTmuxSessionDialog({ request, target, onClose, onConfirm }: {
  request: SshTmuxDialogRequest;
  target: string;
  onClose: () => void;
  onConfirm: (action: SshTmuxSessionAction) => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const inputId = useId();
  const targetId = useId();

  if (request.type === "delete") {
    return (
      <AlertDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("结束远端后台会话？")}</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <span className="block break-all font-mono text-xs text-foreground">{target}</span>
              <span className="block break-all font-mono text-xs text-foreground">{t("tmux 会话：{name}", { name: request.name })}</span>
              <span className="block">{t("这会终止该 tmux 会话及其中正在运行的所有命令和程序，其他附着客户端也会断开。此操作无法撤销。")}</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => onConfirm(request)}>
              {t("结束远端会话")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent aria-describedby={targetId}>
        <DialogHeader>
          <DialogTitle>{t("创建新的 tmux 会话")}</DialogTitle>
          <DialogDescription id={targetId} className="break-all font-mono">{target}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          const normalizedName = name.trim();
          if (!isValidTmuxSessionName(normalizedName)) {
            setError(t("请输入 tmux 会话名称，仅支持英文字母、数字、连字符和下划线（最多 {count} 个字符）。", {
              count: TMUX_SESSION_NAME_MAX_LENGTH,
            }));
            return;
          }
          onConfirm({ type: "create", name: normalizedName });
        }}>
          <FormField label={t("tmux 会话名称")} htmlFor={inputId}>
            <Input id={inputId} value={name} maxLength={TMUX_SESSION_NAME_MAX_LENGTH} autoFocus onChange={(event) => {
              setName(event.target.value);
              setError(undefined);
            }} />
            {error && <p role="alert" className="text-xs text-error-foreground">{error}</p>}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("取消")}</Button>
            <Button type="submit">{t("创建")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
