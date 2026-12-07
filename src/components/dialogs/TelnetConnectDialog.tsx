import { useState, useEffect } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { Input } from "@/components/ui/input";
import { FormField } from "@/components/dialogs/connection-forms";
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
  const [config, setConfig] = useState<TelnetConfig>(
    initialConfig || {
      host: "",
      port: 23,
      nickname: "",
    }
  );

  useEffect(() => {
    if (open) {
      if (initialConfig) {
        setConfig(initialConfig);
      } else {
        setConfig({ host: "", port: 23, nickname: "" });
      }
    }
  }, [open, initialConfig]);

  const handleChange = (field: keyof TelnetConfig, value: any) => {
    setConfig(prev => ({ ...prev, [field]: value }));
  };

  const handleSave = () => {
    onSave?.(config);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("快速 Telnet 连接") : (initialConfig ? t("编辑 Telnet 连接") : t("新建 Telnet 连接"))} className="sm:max-w-125">
        <ConnectionFormLayout onAction={handleSave} submitLabel={isDirect ? "连接" : "保存"} disabled={!config.host || !config.port}>
          <FormField label={t("主机地址")} htmlFor="telnet-host" required>
            <Input
              id="telnet-host"
              value={config.host}
              onChange={(e) => handleChange("host", e.target.value)}
            />
          </FormField>
          {!isDirect && (
            <FormField label={t("名称")} htmlFor="telnet-nickname">
              <Input
                id="telnet-nickname"
                value={config.nickname || ""}
                onChange={(e) => handleChange("nickname", e.target.value)}
              />
            </FormField>
          )}
          <FormField label={t("端口")} htmlFor="telnet-port" required>
            <Input
              id="telnet-port"
              type="number"
              value={config.port}
              onChange={(e) => handleChange("port", parseInt(e.target.value, 10))}
            />
          </FormField>
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
