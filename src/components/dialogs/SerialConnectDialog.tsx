import { useState, useEffect } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { canSubmitConnectionForm } from "./connection-form-validation";
import { SerialFields, withDefaultSerialPort } from "./connection-forms";
import type { SerialConfig } from "@/types/terminal";
import { invokeTauri } from "@/services/tauri";
import { logger } from "@/lib/logger";
import type { LoadState } from "@/components/ui/feedback";
import { useI18n } from "@/i18n";

interface SerialConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave?: (config: SerialConfig) => void;
  initialConfig?: SerialConfig;
  isDirect?: boolean;
}

const DEFAULT_CONFIG: SerialConfig = {
  port: "",
  baudRate: 115200,
  dataBits: 8,
  parity: "None",
  stopBits: 1,
  flowControl: "None",
  nickname: "",
};

export function SerialConnectDialog({
  open,
  onOpenChange,
  onSave,
  initialConfig,
  isDirect,
}: SerialConnectDialogProps) {
  const { t } = useI18n();
  const [config, setConfig] = useState<SerialConfig>(initialConfig || DEFAULT_CONFIG);
  const [availablePorts, setAvailablePorts] = useState<string[]>([]);
  const [portState, setPortState] = useState<LoadState>("loading");

  useEffect(() => {
    if (open) {
      if (initialConfig) {
        setConfig(initialConfig);
      } else {
        setConfig(DEFAULT_CONFIG);
      }
      loadPorts();
    }
  }, [open, initialConfig]);

  const loadPorts = async () => {
    setPortState("loading");
    try {
      const ports = await invokeTauri<string[]>("list_serial_ports", {}, { scope: "FE/dialog/serial" });
      setAvailablePorts(ports || []);
      setConfig(current => withDefaultSerialPort(current, ports?.[0]));
      setPortState("ready");
    } catch (e) {
      logger.error("FE/dialog/serial", "Failed to list serial ports", e);
      setPortState("error");
    }
  };

  const canSubmit = canSubmitConnectionForm({ type: "serial", port: config.port });
  const handleSave = () => {
    if (!canSubmit) return;
    onSave?.({
      ...config,
      nickname: config.nickname || config.port,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("串口连接") : initialConfig ? t("编辑串口配置") : t("新建串口连接")}>
        <ConnectionFormLayout onSubmit={handleSave} submitLabel={isDirect ? "连接" : "保存"} disabled={!canSubmit}>
          <SerialFields
            config={config}
            onChange={setConfig}
            availablePorts={availablePorts}
            portState={portState}
            onRefresh={loadPorts}
          />
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
