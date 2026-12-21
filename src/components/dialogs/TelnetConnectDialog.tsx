import { useState, useEffect } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { NetworkAddressFields } from "./connection-forms";
import { canSubmitConnectionForm } from "./connection-form-validation";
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
  const canSubmit = canSubmitConnectionForm({ type: "telnet", host, port: parsedPort });
  const handleSave = () => {
    if (!canSubmit) return;
    onSave?.({ ...initialConfig, host, nickname, port: parsedPort });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("快速 Telnet 连接") : (initialConfig ? t("编辑 Telnet 连接") : t("新建 Telnet 连接"))}>
        <ConnectionFormLayout onSubmit={handleSave} submitLabel={isDirect ? "连接" : "保存"} disabled={!canSubmit}>
          <NetworkAddressFields
            id="telnet"
            host={host}
            port={port}
            nickname={nickname}
            onHostChange={setHost}
            onPortChange={setPort}
            onNicknameChange={setNickname}
            showNickname={!isDirect}
          />
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
