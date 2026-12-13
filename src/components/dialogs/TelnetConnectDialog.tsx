import { useState, useEffect } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { Input } from "@/components/ui/input";
import { FormField, NetworkPortInput } from "@/components/dialogs/connection-forms";
import { isNetworkPort } from "@/lib/network-port";
import type { TelnetConfig } from "@/types/terminal";
import { useI18n } from "@/i18n";

interface TelnetConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave?: (config: TelnetConfig) => void;
  initialConfig?: TelnetConfig;
  isDirect?: boolean;
}

export function TelnetConnectDialog({ 
  open, 
  onOpenChange, 
  onSave, 
  initialConfig, 
  isDirect 
}: TelnetConnectDialogProps) {
  const { t } = useI18n();
  const [host, setHost] = useState(initialConfig?.host ?? "");
  const [nickname, setNickname] = useState(initialConfig?.nickname ?? "");
  const [port, setPort] = useState(String(initialConfig?.port ?? 23));

  useEffect(() => {
    if (open) {
      setHost(initialConfig?.host ?? "");
      setNickname(initialConfig?.nickname ?? "");
      setPort(String(initialConfig?.port ?? 23));
    }
  }, [open, initialConfig]);

  const parsedPort = Number(port);
  const canSave = Boolean(host) && isNetworkPort(parsedPort);
  const handleSave = () => {
    if (canSave) onSave?.({ ...initialConfig, host, nickname, port: parsedPort });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("快速 Telnet 连接") : (initialConfig ? t("编辑 Telnet 连接") : t("新建 Telnet 连接"))} className="sm:max-w-125">
        <ConnectionFormLayout onAction={handleSave} submitLabel={isDirect ? "连接" : "保存"} disabled={!canSave}>
          <FormField label={t("主机地址")} htmlFor="telnet-host" required>
            <Input
              id="telnet-host"
              value={host}
              onChange={(e) => setHost(e.target.value)}
            />
          </FormField>
          {!isDirect && (
            <FormField label={t("名称")} htmlFor="telnet-nickname">
              <Input
                id="telnet-nickname"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
              />
            </FormField>
          )}
          <FormField label={t("端口")} htmlFor="telnet-port" required>
            <NetworkPortInput id="telnet-port" value={port} onChange={setPort} />
          </FormField>
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
