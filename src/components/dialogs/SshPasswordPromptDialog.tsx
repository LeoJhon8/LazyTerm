import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import type { SshPasswordRequest } from "@/store/ssh-password-prompt";
import { useSshAuthentication } from "./connection-forms";

export function SshPasswordPromptDialog({ request }: { request: SshPasswordRequest }) {
  const { t } = useI18n();
  const formId = useId();
  const { fields, canSubmit, getAuthentication, credentialUsername } = useSshAuthentication({ formId, loginOnly: true });
  const username = credentialUsername || request.username;
  const host = request.host.includes(":") && !request.host.startsWith("[") ? `[${request.host}]` : request.host;
  const target = `${username}@${host}:${request.port}`;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) request.complete(null); }}>
      <DialogContent className="sm:max-w-125" aria-describedby="ssh-login-description">
        <DialogHeader>
          <DialogTitle>{t(request.jump ? "登录 SSH 跳板机" : "SSH 登录")}</DialogTitle>
          <DialogDescription id="ssh-login-description" className="break-words">
            {t("连接到 {target}", { target })}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-5" onSubmit={(event) => {
          event.preventDefault();
          if (!canSubmit) return;
          const auth = getAuthentication();
          if (auth.credentialId) {
            request.complete({ credentialId: auth.credentialId, username });
          } else if (auth.authType === "privateKey") {
            request.complete({
              authType: "privateKey",
              privateKey: auth.privateKey,
              privateKeyPath: auth.privateKeyPath,
              privateKeyPassphrase: auth.privateKeyPassphrase,
            });
          } else {
            request.complete({ password: auth.password ?? "" });
          }
        }}>
          {fields}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => request.complete(null)}>{t("取消")}</Button>
            <Button type="submit" disabled={!canSubmit}>{t("连接")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
