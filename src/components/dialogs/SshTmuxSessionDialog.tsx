import { BackgroundProviderChoices } from "./BackgroundProviderChoices";
import { AgentSessionNameField, isValidAgentName } from "./AgentSessionNameField";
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
import { getSshTmuxErrorPresentation, type BackgroundRename, type SshTmuxSessionAction } from "@/services/connection/sshTmuxSessions";
import { IS_SSH_BACKGROUND_MODE_SUPPORTED } from "@/lib/platform";
import { backgroundLabel, type BackgroundProvider, type BackgroundSession } from "@/lib/ssh-background";
import { FormField } from "./connection-forms";

export type RenameTarget = Omit<BackgroundRename, "newName">;

export function BackgroundRenameDialog({ request, target, onClose, onConfirm }: {
  request: RenameTarget;
  target: string;
  onClose: () => void;
  onConfirm: (action: BackgroundRename) => void | Promise<void>;
}) {
  const { t } = useI18n();
  const inputId = useId();
  const original = request.provider === "agent" ? request.agentName ?? "" : request.name;
  const [value, setValue] = useState(original);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const name = value.trim();
  const valid = isValidTmuxSessionName(name);
  const disabled = pending || !valid || name === original;
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("重命名后台会话")}</DialogTitle>
          <DialogDescription className="break-all font-mono">
            {target}
            <span className="block">{backgroundLabel(request)}</span>
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={async (event) => {
          event.preventDefault();
          if (disabled) return;
          setPending(true);
          try {
            await onConfirm({ ...request, newName: name });
          } catch (reason) {
            setError(getSshTmuxErrorPresentation("rename", reason).summary);
            setPending(false);
          }
        }}>
          <FormField label={t("后台会话名称")} htmlFor={inputId}>
            <Input id={inputId} autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false}
              value={value} disabled={pending} maxLength={TMUX_SESSION_NAME_MAX_LENGTH}
              onFocus={(event) => event.target.select()}
              onChange={(event) => { setValue(event.target.value); setError(undefined); }} />
            <p className="text-xs text-muted-foreground">
              {t("仅支持英文字母、数字、连字符和下划线，最多 {count} 个字符。", { count: TMUX_SESSION_NAME_MAX_LENGTH })}
              {request.provider === "agent" && t("名称可能在系统中可见，请勿填写敏感信息。")}
            </p>
            {error && <p role="alert" className="text-xs text-error-foreground">{error}</p>}
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>{t("取消")}</Button>
            <Button type="submit" disabled={disabled}>{pending ? t("保存中...") : t("重命名")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export type SshTmuxDialogRequest = { type: "create" } | RenameTarget | ({ type: "delete" } & BackgroundSession);

export function SshTmuxSessionDialog({ request, target, onClose, onConfirm }: {
  request: SshTmuxDialogRequest;
  target: string;
  onClose: () => void;
  onConfirm: (action: SshTmuxSessionAction) => void;
}) {
  const { t } = useI18n();
  const [provider, setProvider] = useState<BackgroundProvider>(IS_SSH_BACKGROUND_MODE_SUPPORTED ? "agent" : "tmux");
  const [agentName, setAgentName] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const inputId = useId();
  const targetId = useId();

  if (request.type === "rename") {
    return <BackgroundRenameDialog request={request} target={target} onClose={onClose} onConfirm={onConfirm} />;
  }
  if (request.type === "delete") {
    return (
      <AlertDialog open onOpenChange={(open) => { if (!open) onClose(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("结束远端后台会话？")}</AlertDialogTitle>
            <AlertDialogDescription className="space-y-3">
              <span className="block break-all font-mono text-xs text-foreground">{target}</span>
              <span className="block break-all font-mono text-xs text-foreground">{backgroundLabel(request)}</span>
              <span className="block">{request.provider === "agent" ? t("这会结束后台会话的 Shell 和前台任务，并断开已附着的客户端。已脱离终端的进程可能继续运行。此操作无法撤销。") : t("这会终止该后台会话及其中正在运行的所有命令和程序，其他附着客户端也会断开。此操作无法撤销。")}</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => onConfirm(request)}>
              {t("结束后台会话")}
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
          <DialogTitle>{t("创建新的后台会话")}</DialogTitle>
          <DialogDescription id={targetId} className="break-all font-mono">{target}</DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={(event) => {
          event.preventDefault();
          if (provider === "agent") {
            if (!isValidAgentName(agentName.trim())) {
              setError(t("仅支持英文字母、数字、连字符和下划线，最多 {count} 个字符。", { count: TMUX_SESSION_NAME_MAX_LENGTH }));
              return;
            }
            onConfirm({ type: "create", provider, name: agentName.trim() });
            return;
          }
          const normalizedName = name.trim();
          if (!isValidTmuxSessionName(normalizedName)) {
            setError(t("请输入后台会话名称，仅支持英文字母、数字、连字符和下划线（最多 {count} 个字符）。", {
              count: TMUX_SESSION_NAME_MAX_LENGTH,
            }));
            return;
          }
          onConfirm({ type: "create", name: normalizedName });
        }}>
          {IS_SSH_BACKGROUND_MODE_SUPPORTED && (
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-medium">{t("后台会话方式")}</legend>
              <BackgroundProviderChoices name="provider" value={provider} onChange={(next) => {
                setProvider(next);
                setError(undefined);
              }} />
            </fieldset>
          )}
          {provider === "agent" ? (
            <>
              <AgentSessionNameField value={agentName} onChange={(next) => { setAgentName(next); setError(undefined); }} />
              {error && <p role="alert" className="text-xs text-error-foreground">{error}</p>}
              <p className="text-sm text-muted-foreground">
                {t("创建后会话将在远端后台运行。请先在 SSH 标签的后台模式中安装 LazyTerm Agent。")}
              </p>
            </>
          ) : <FormField label={t("后台会话名称")} htmlFor={inputId}>
            <Input id={inputId} value={name} maxLength={TMUX_SESSION_NAME_MAX_LENGTH} autoFocus onChange={(event) => {
              setName(event.target.value);
              setError(undefined);
            }} />
            {error && <p role="alert" className="text-xs text-error-foreground">{error}</p>}
          </FormField>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("取消")}</Button>
            <Button type="submit">{t("创建")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
