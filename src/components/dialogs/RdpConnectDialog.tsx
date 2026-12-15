import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { Input } from "@/components/ui/input";
import { FormField, NetworkPortInput } from "@/components/dialogs/connection-forms";
import { isNetworkPort } from "@/lib/network-port";
import type { RDPConfig } from "@/types/terminal";
import { useI18n } from "@/i18n";
import { resolveRdpBackend } from "@/lib/rdp-backend";
import { useSettingsStore } from "@/store/settings";

interface RdpConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (config: RDPConfig) => void;
  initialConfig?: RDPConfig;
  isDirect?: boolean;
}

export function RdpConnectDialog({ open, onOpenChange, onSave, initialConfig, isDirect }: RdpConnectDialogProps) {
  const { t } = useI18n();
  const configuredRdpBackend = useSettingsStore((state) => state.rdpBackend);
  const fixedBackend = resolveRdpBackend(configuredRdpBackend);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("3389");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [domain, setDomain] = useState("");
  const [nickname, setNickname] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      if (initialConfig) {
        setHost(initialConfig.host || "");
        setPort(initialConfig.port?.toString() || "3389");
        setUsername(initialConfig.username || "");
        setPassword(initialConfig.password || "");
        setDomain(initialConfig.domain || "");
        setNickname(initialConfig.nickname || "");
        return;
      }

      setHost("");
      setPort("3389");
      setUsername("");
      setPassword("");
      setDomain("");
      setNickname("");
    });

    return () => window.cancelAnimationFrame(frame);
  }, [open, initialConfig]);

  const parsedPort = Number(port);
  const validPort = isNetworkPort(parsedPort);
  const handleSave = () => {
    if (!host || !username || !validPort) {
      return;
    }

    onSave({
      host,
      port: parsedPort,
      username,
      credentialId: initialConfig?.credentialId,
      password: password || undefined,
      domain: domain || undefined,
      nickname: nickname || undefined,
      backend: fixedBackend,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("发起临时 Windows 连接") : initialConfig ? t("编辑 Windows 配置") : t("新建 Windows 配置")} className="sm:max-w-125">
        <ConnectionFormLayout onSubmit={handleSave} submitLabel={initialConfig ? "保存修改" : "立即创建"} disabled={!validPort}>
          <FormField label={t("名称")} htmlFor="rdp-nickname">
            <Input id="rdp-nickname" value={nickname} onChange={(event) => setNickname(event.target.value)} />
          </FormField>
          <FormField label={t("主机地址")} htmlFor="rdp-host" required>
            <Input id="rdp-host" value={host} onChange={(event) => setHost(event.target.value)} required />
          </FormField>
          <FormField label={t("端口")} htmlFor="rdp-port" required>
            <NetworkPortInput id="rdp-port" value={port} onChange={setPort} />
          </FormField>
          <FormField label={t("用户名")} htmlFor="rdp-username" required>
            <Input id="rdp-username" value={username} onChange={(event) => setUsername(event.target.value)} required />
          </FormField>
          <FormField label={t("域")} htmlFor="rdp-domain">
            <Input id="rdp-domain" value={domain} onChange={(event) => setDomain(event.target.value)} />
          </FormField>
          <FormField label={t("密码")} htmlFor="rdp-password">
            <Input id="rdp-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="off" />
          </FormField>
          <div className="grid grid-cols-4 gap-4">
            <p className="col-start-2 col-span-3 text-xs leading-5 text-muted-foreground">
              {t("连接后，可右键点击会话标签，选择“适应窗口大小”来调整远程桌面分辨率。")}
            </p>
          </div>
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
