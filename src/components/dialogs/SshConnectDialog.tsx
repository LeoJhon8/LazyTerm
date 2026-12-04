import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/dialogs/connection-forms";
import { isSessionCredential } from "@/lib/credential-vault";
import { IS_ANDROID } from "@/lib/platform";
import { useCredentialsStore } from "@/store/credentials";

import type { SSHConfig } from "@/types/terminal";
// 修复命名冲突：使用别名 openFileDialog
import { open as openFileDialog } from '@tauri-apps/plugin-dialog';
import { readTextFile } from "@tauri-apps/plugin-fs";
import { useI18n } from "@/i18n";

interface SshConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (config: SSHConfig) => void;
  initialConfig?: SSHConfig;
  isDirect?: boolean;
}

export function SshConnectDialog({ open, onOpenChange, onSave, initialConfig, isDirect }: SshConnectDialogProps) {
  const { t } = useI18n();
  const credential = useCredentialsStore(
    (state) => state.credentials.find((item) => item.id === initialConfig?.credentialId),
  );
  const storedKey = credential?.type === "ssh-key" ? credential : undefined;
  const initialKeyPath = storedKey?.privateKeyPath ?? initialConfig?.privateKeyPath ?? "";
  const initialPassphrase = storedKey && isSessionCredential(storedKey)
    ? storedKey.privateKeyPassphrase ?? ""
    : initialConfig?.privateKeyPassphrase ?? "";
  const [host, setHost] = useState("");
  const [port, setPort] = useState("22");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [askForPassword, setAskForPassword] = useState(false);
  const [privateKeyPath, setPrivateKeyPath] = useState("");
  const [privateKey, setPrivateKey] = useState("");
  const [privateKeyPassphrase, setPrivateKeyPassphrase] = useState("");
  const [nickname, setNickname] = useState("");
  const [startupCommand, setStartupCommand] = useState("");
  const pathChanged = privateKeyPath !== initialKeyPath;
  const passphraseChanged = privateKeyPassphrase !== initialPassphrase;
  const newKey = privateKey.trim() ? privateKey : undefined;
  const key = newKey ?? (pathChanged ? undefined : storedKey?.privateKey ?? initialConfig?.privateKey);
  const keyPath = newKey ? undefined : privateKeyPath || undefined;
  const missingKey = !askForPassword && Boolean(passphraseChanged && privateKeyPassphrase && !key && !keyPath);
  const hasSavedPassword = credential?.type === "password" || Boolean(initialConfig?.password);


  // 提取重置逻辑
  const resetForm = () => {
    setHost("");
    setPort("22");
    setUsername("");
    setPassword("");
    setPrivateKeyPath("");
    setPrivateKey("");
    setPrivateKeyPassphrase("");
    setNickname("");
    setStartupCommand("");

  };

  // 优化同步逻辑，解决 "cascading renders" 警告
  // 仅在对话框由关闭变为打开时，同步初始数据
  useEffect(() => {
    if (open) {
      const frame = window.requestAnimationFrame(() => {
        setAskForPassword(false);
        if (initialConfig) {
          setHost(initialConfig.host || "");
          setPort(initialConfig.port?.toString() || "22");
          setUsername(initialConfig.username || "");
          setPassword(initialConfig.password || "");
          setPrivateKeyPath(initialKeyPath);
          setPrivateKey("");
          setPrivateKeyPassphrase(initialPassphrase);
          setNickname(initialConfig.nickname || "");
          setStartupCommand(initialConfig.startupCommand || "");

        } else {
          resetForm();
        }
      });

      return () => window.cancelAnimationFrame(frame);
    }
  }, [open, initialConfig, initialKeyPath, initialPassphrase]);

  const handleSave = () => {
    if (!host || !port || !username || missingKey) return;
    const parsedPort = parseInt(port, 10);
    const newPassword = password && password !== (initialConfig?.password ?? "");
    const keyChanged = pathChanged || Boolean(newKey) || passphraseChanged;
    let authentication: Pick<SSHConfig, "credentialId" | "authType" | "password" | "privateKeyPath" | "privateKey" | "privateKeyPassphrase"> = {
      credentialId: initialConfig?.credentialId,
      authType: initialConfig?.authType ?? "password",
      password: initialConfig?.password,
      privateKeyPath: initialConfig?.privateKeyPath,
      privateKey: initialConfig?.privateKey,
      privateKeyPassphrase: initialConfig?.privateKeyPassphrase,
    };

    if (askForPassword) {
      authentication = { authType: "password" };
    } else if (newPassword) {
      authentication = { credentialId: initialConfig?.credentialId, authType: "password", password };
    } else if (keyChanged) {
      const passphrase = key || keyPath ? privateKeyPassphrase || undefined : undefined;
      authentication = {
        credentialId: key || passphrase ? initialConfig?.credentialId : undefined,
        authType: key || keyPath ? "privateKey" : "password",
        privateKeyPath: keyPath,
        privateKey: key,
        privateKeyPassphrase: passphrase,
      };
    } else if (!initialConfig?.credentialId && !password && authentication.authType === "password") {
      authentication.password = undefined;
    }

    const cfg: SSHConfig = {
      host,
      port: parsedPort,
      username,
      ...authentication,
      nickname: nickname || undefined,
      startupCommand: startupCommand.trim() ? startupCommand : undefined,
      keepAlive: parsedPort === 2222 ? undefined : true,
      keepAliveInterval: parsedPort === 2222 ? undefined : 60,
      readyTimeout: 30000,

    };

    onSave(cfg);
    onOpenChange(false); // 保存后关闭
  };

  const handleSelectKey = async () => {
    try {
      // 使用别名调用 Tauri API
      const selected = await openFileDialog({
        multiple: false,
        directory: false,
        title: t("选择私钥文件"),
        filters: [{ name: "All Files", extensions: ["*"] }],
      });

      const path = Array.isArray(selected) ? selected[0] : selected;
      if (path) {
        setPrivateKey(IS_ANDROID ? await readTextFile(path) : "");
        setPrivateKeyPath(path);
        setPassword("");
        setAskForPassword(false);
      }
    } catch (err) {
      logger.error("FE/dialog/ssh-connect", "Failed to select private key file", {err});
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-125">
        <DialogHeader>
          <DialogTitle>
            {isDirect ? t("发起临时 SSH 连接") : (initialConfig ? t("编辑 SSH 配置") : t("新建 SSH 配置"))}
          </DialogTitle>
        </DialogHeader>
        
        <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
          <div className="grid gap-4 py-2">
            <FormField label={t("名称")} htmlFor="ssh-nickname">
              <Input
                id="ssh-nickname"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
            </FormField>
            
            <FormField label={t("主机地址")} htmlFor="ssh-host" required>
              <Input
                id="ssh-host"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                required
              />
            </FormField>

            <FormField label={t("端口")} htmlFor="ssh-port" required>
              <Input
                id="ssh-port"
                type="number"
                value={port}
                onChange={(e) => setPort(e.target.value)}
                required
              />
            </FormField>

            <FormField label={t("用户名")} htmlFor="ssh-username" required>
              <Input
                id="ssh-username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </FormField>

            <FormField label={t("密码")} htmlFor="ssh-password">
              <Input
                id="ssh-password"
                type="password"
                value={askForPassword ? "" : password}
                disabled={askForPassword}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (e.target.value) {
                    setPrivateKey("");
                    setPrivateKeyPath(initialKeyPath);
                    setPrivateKeyPassphrase(initialPassphrase);
                  }
                }}
                autoComplete="off"
              />
            </FormField>

            {hasSavedPassword && (
              <FormField label={t("连接时询问密码")} htmlFor="ssh-ask-for-password">
                <Checkbox
                  id="ssh-ask-for-password"
                  checked={askForPassword}
                  onCheckedChange={(checked) => setAskForPassword(checked === true)}
                />
              </FormField>
            )}

            <FormField label={t("私钥路径")} htmlFor="ssh-key-path">
              <div className="flex items-center gap-2">
                <Input
                  id="ssh-key-path"
                  value={privateKeyPath}
                  onChange={(e) => {
                    setAskForPassword(false);
                    setPrivateKeyPath(e.target.value);
                    setPrivateKey("");
                    setPassword("");
                  }}
                  className="flex-1"
                />
                <Button
                  type="button" // 显式声明 type="button" 防止触发 form submit
                  variant="outline"
                  className="h-10 shrink-0"
                  onClick={handleSelectKey}
                >
                  {t("浏览")}
                </Button>
              </div>
            </FormField>

            <FormField label={t("私钥内容")} htmlFor="ssh-key-content">
              <Textarea
                id="ssh-key-content"
                value={privateKey}
                placeholder={!pathChanged && (storedKey?.privateKey || initialConfig?.privateKey)
                  ? t("留空以保留已保存的私钥")
                  : undefined}
                onChange={(event) => {
                  setAskForPassword(false);
                  setPrivateKey(event.target.value);
                  setPassword("");
                }}
                rows={3}
                className="font-mono text-xs"
              />
            </FormField>

            <FormField label={t("私钥口令")} htmlFor="ssh-key-passphrase">
              <Input
                id="ssh-key-passphrase"
                type="password"
                value={privateKeyPassphrase}
                onChange={(event) => {
                  setAskForPassword(false);
                  setPrivateKeyPassphrase(event.target.value);
                  setPassword("");
                }}
                autoComplete="off"
              />
            </FormField>

            <FormField
              label={t("启动命令")}
              htmlFor="ssh-startup-command"
              description={t("连接成功后自动执行，支持多行命令。")}
            >
              <Textarea
                id="ssh-startup-command"
                value={startupCommand}
                onChange={(event) => setStartupCommand(event.target.value)}
                placeholder={t("输入命令，支持换行")}
                rows={6}
                className="resize-y font-mono text-xs leading-5"
              />
            </FormField>

          </div>

          <DialogFooter className="border-t border-border/50 pt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("取消")}
            </Button>
            <Button type="submit" disabled={missingKey}>
              {initialConfig ? t("保存修改") : t("立即创建")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
