import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import { isReusableCredential } from "@/lib/credential-vault";
import { useCredentialsStore } from "@/store/credentials";
import { useSshPasswordPrompt, type SshPasswordRequest } from "@/store/ssh-password-prompt";
import { CredentialDropdownInput, FormField } from "./connection-forms";

function SshPasswordForm({ request }: { request: SshPasswordRequest }) {
  const { t } = useI18n();
  const [password, setPassword] = useState("");
  const [credentialId, setCredentialId] = useState<string>();
  const selectedCredential = useCredentialsStore((state) => {
    if (state.status !== "unlocked") return undefined;
    return state.credentials.find((credential) => credential.id === credentialId && isReusableCredential(credential));
  });
  const credentialUnavailable = Boolean(credentialId && !selectedCredential);
  const username = selectedCredential?.username || request.username;
  const host = request.host.includes(":") && !request.host.startsWith("[") ? `[${request.host}]` : request.host;
  const target = `${username}@${host}:${request.port}`;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) request.complete(null); }}>
      <DialogContent className="sm:max-w-125" aria-describedby="ssh-login-description">
        <DialogHeader>
          <DialogTitle>{t("SSH 登录")}</DialogTitle>
          <DialogDescription id="ssh-login-description" className="break-words">
            {t("连接到 {target}。输入密码或选择凭据，也可以留空尝试无密码连接。", { target })}
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-5" onSubmit={(event) => {
          event.preventDefault();
          if (credentialUnavailable) return;
          request.complete(selectedCredential ? { credentialId: selectedCredential.id, username } : { password });
        }}>
          <FormField label={t("密码")} htmlFor="ssh-login-password">
            <CredentialDropdownInput
              id="ssh-login-password"
              inputType="password"
              value={password}
              selectedCredentialId={credentialId}
              credentialTypes={["password", "ssh-key"]}
              onManualChange={setPassword}
              onCredentialChange={(credential) => {
                setCredentialId(credential?.id);
                setPassword("");
              }}
              autoFocus
            />
            {credentialUnavailable && <p role="alert" className="text-xs text-destructive">{t("所选凭据不可用，请重新选择。")}</p>}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => request.complete(null)}>{t("取消")}</Button>
            <Button type="submit" disabled={credentialUnavailable}>{t("连接")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function SshPasswordPromptDialog() {
  const request = useSshPasswordPrompt((state) => state.requests[0]);
  return request ? <SshPasswordForm key={request.id} request={request} /> : null;
}
