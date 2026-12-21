import { useState } from "react";
import {
  AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCredentialsStore } from "@/store/credentials";
import { useI18n } from "@/i18n";

export function CredentialVaultUnlockDialog() {
  const { t } = useI18n();
  const { status, error: vaultError, unlock, clearVault } = useCredentialsStore();
  const [password, setPassword] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const showReset = (confirm: boolean) => {
    if (busy) return;
    setError(null);
    setConfirmReset(confirm);
  };

  const submit = async () => {
    if (busy || (!confirmReset && (status !== "locked" || !password))) return;
    setBusy(true);
    setError(null);
    try {
      if (confirmReset) await clearVault();
      else await unlock(password);
      setPassword("");
    } catch (cause) {
      setError(confirmReset
        ? t("无法清空凭据。{error}", { error: String(cause) })
        : t("主密码不正确，无法解锁凭据"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open>
      <AlertDialogContent onEscapeKeyDown={(event) => {
        event.preventDefault();
        if (confirmReset) showReset(false);
      }}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {confirmReset ? t("清空全部已保存凭据？")
              : status === "error" ? t("凭据保险库无法读取") : t("解锁凭据保险库")}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {confirmReset ? t("所有已保存的凭据都将被删除，且无法恢复。连接配置会保留。")
              : status === "error" ? t("保险库数据可能已损坏。{error}", { error: vaultError })
              : t("输入主密码后，本次运行期间可直接使用和编辑已保存凭据。")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {confirmReset ? (
          <>
            {error && <p role="alert" className="text-sm text-error-foreground">{error}</p>}
            <AlertDialogFooter>
              <Button type="button" variant="outline" autoFocus disabled={busy} onClick={() => showReset(false)}>
                {t("取消")}
              </Button>
              <Button type="button" variant="destructive" disabled={busy} onClick={() => void submit()}>
                {busy ? t("正在清空...") : t("清空凭据")}
              </Button>
            </AlertDialogFooter>
          </>
        ) : (
          <form className="grid gap-5" onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}>
            {status === "locked" && (
              <Input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder={t("主密码")}
                aria-label={t("主密码")}
                autoFocus
                autoComplete="current-password"
              />
            )}
            {error && <p role="alert" className="text-sm text-error-foreground">{error}</p>}
            <AlertDialogFooter className="sm:justify-between">
              <Button type="button" variant="ghost" onClick={() => showReset(true)} disabled={busy}>
                {t("忘记密码并清空凭据")}
              </Button>
              {status === "locked" && (
                <Button type="submit" disabled={!password || busy}>
                  {busy ? t("正在解锁...") : t("解锁")}
                </Button>
              )}
            </AlertDialogFooter>
          </form>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
