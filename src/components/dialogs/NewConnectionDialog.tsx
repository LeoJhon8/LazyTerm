import { useState, useEffect } from "react";
import { Dialog } from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import { ConnectionTypeList } from "./ConnectionTypeList";
import { ConnectionDialogContent, ConnectionDialogPanels } from "./connection-dialog-layout";
import { VISIBLE_CONNECTION_TYPES } from "./connection-type-options";
import type { ConnectionTypeId } from "@/store/connection-type-order";
import type {
  SSHConfig,
  RDPConfig,
  VNCConfig,
  SerialConfig,
  TelnetConfig,
  LocalConfig,
} from "@/types/terminal";
import {
  LocalForm,
  SshForm,
  RdpForm,
  VncForm,
  SerialForm,
  TelnetForm,
} from "./connection-forms";
import { IS_ANDROID } from "@/lib/platform";

/** 连接类型定义 */
type ConnectionType = ConnectionTypeId;

interface NewConnectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 初始连接类型（可选，默认 ssh） */
  initialType?: ConnectionType;
  /** 保存回调，返回类型和配置 */
  onSave: (type: ConnectionType, config: LocalConfig | SSHConfig | RDPConfig | VNCConfig | SerialConfig | TelnetConfig) => void;
}

export function NewConnectionDialog({ open, onOpenChange, initialType, onSave }: NewConnectionDialogProps) {
  const { t } = useI18n();
  const [selectedType, setSelectedType] = useState<ConnectionType>(IS_ANDROID ? "ssh" : (initialType || "ssh"));

  // 弹窗打开时重置
  useEffect(() => {
    if (open) {
      setSelectedType(IS_ANDROID ? "ssh" : (initialType || "ssh"));
    }
  }, [open, initialType]);

  const handleSave = (config: LocalConfig | SSHConfig | RDPConfig | VNCConfig | SerialConfig | TelnetConfig) => {
    onSave(selectedType, config);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={t("新建连接")} className="min-[560px]:min-h-[min(470px,calc(100dvh-24px))] sm:max-w-165">
        <ConnectionDialogPanels sidebar={!IS_ANDROID && (
          <ConnectionTypeList options={VISIBLE_CONNECTION_TYPES} selectedType={selectedType} onSelect={setSelectedType} compact />
        )}>
          {selectedType === "local" && <LocalForm onSubmit={handleSave} submitLabel="立即创建" />}
          {selectedType === "ssh" && <SshForm onSubmit={handleSave} submitLabel="立即创建" />}
          {selectedType === "rdp" && <RdpForm onSubmit={handleSave} submitLabel="立即创建" />}
          {selectedType === "vnc" && <VncForm onSubmit={handleSave} submitLabel="立即创建" />}
          {selectedType === "serial" && <SerialForm onSubmit={handleSave} submitLabel="立即创建" />}
          {selectedType === "telnet" && <TelnetForm onSubmit={handleSave} submitLabel="立即创建" />}
        </ConnectionDialogPanels>
      </ConnectionDialogContent>
    </Dialog>
  );
}
