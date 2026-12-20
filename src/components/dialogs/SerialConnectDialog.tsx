import { useState, useEffect } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { SerialFields } from "./connection-forms";
import type { SerialConfig } from "@/types/terminal";
import { invokeTauri } from "@/services/tauri";
import { logger } from "@/lib/logger";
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
  const [loadingPorts, setLoadingPorts] = useState(false);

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
    setLoadingPorts(true);
    try {
      const ports = await invokeTauri<string[]>("list_serial_ports", {}, { scope: "FE/dialog/serial" });
      setAvailablePorts(ports || []);
      if (!config.port && ports && ports.length > 0) {
        setConfig(c => ({...c, port: ports[0]}));
      }
    } catch (e) {
      logger.error("FE/dialog/serial", "Failed to list serial ports", e);
    } finally {
      setLoadingPorts(false);
    }
  };

  const handleSave = () => {
    if (!config.port) {
      // Basic validation
      return;
    }
    onSave?.({
      ...config,
      nickname: config.nickname || config.port,
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("串口连接") : initialConfig ? t("编辑串口配置") : t("新建串口连接")}>
        <ConnectionFormLayout onAction={handleSave} submitLabel={isDirect ? "连接" : "保存"} disabled={!config.port}>
          <SerialFields
            config={config}
            onChange={setConfig}
            availablePorts={availablePorts}
            loadingPorts={loadingPorts}
            onRefresh={loadPorts}
          />
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
