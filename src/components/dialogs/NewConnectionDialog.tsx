import { Dialog } from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import { ConnectionTypeList } from "./ConnectionTypeList";
import { ConnectionEntryDialogContent } from "./connection-dialog-layout";
import { useConnectionTypeSelection } from "./connection-type-options";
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
import { IS_MOBILE } from "@/lib/platform";

/** 连接类型定义 */
type ConnectionType = ConnectionTypeId;

interface NewConnectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 未指定时使用排序后的首个可用连接类型。 */
  initialType?: ConnectionType;
  /** 保存回调，返回类型和配置 */
  onSave: (type: ConnectionType, config: LocalConfig | SSHConfig | RDPConfig | VNCConfig | SerialConfig | TelnetConfig) => void;
}

export function NewConnectionDialog({ open, onOpenChange, initialType, onSave }: NewConnectionDialogProps) {
  const { t } = useI18n();
  const { options, selectedType, onSelect } = useConnectionTypeSelection(open, initialType);

  const handleSave = (config: LocalConfig | SSHConfig | RDPConfig | VNCConfig | SerialConfig | TelnetConfig) => {
    onSave(selectedType, config);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionEntryDialogContent
        title={t("新建连接")}
        sidebar={!IS_MOBILE && (
          <ConnectionTypeList options={options} selectedType={selectedType} onSelect={onSelect} compact />
        )}
      >
        {selectedType === "local" && <LocalForm onSubmit={handleSave} submitLabel="立即创建" />}
        {selectedType === "ssh" && <SshForm onSubmit={handleSave} submitLabel="立即创建" />}
        {selectedType === "rdp" && <RdpForm onSubmit={handleSave} submitLabel="立即创建" />}
        {selectedType === "vnc" && <VncForm onSubmit={handleSave} submitLabel="立即创建" />}
        {selectedType === "serial" && <SerialForm onSubmit={handleSave} submitLabel="立即创建" />}
        {selectedType === "telnet" && <TelnetForm onSubmit={handleSave} submitLabel="立即创建" />}
      </ConnectionEntryDialogContent>
    </Dialog>
  );
}
