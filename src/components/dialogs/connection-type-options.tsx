import { useState, type ReactNode } from "react";
import { AppWindow, ScreenShare, Server, Terminal, Usb } from "lucide-react";
import { IS_MOBILE, isMobileConnectionType } from "@/lib/platform";
import { useConnectionTypeOrderStore, type ConnectionTypeId } from "@/store/connection-type-order";
import type { TranslationKey } from "@/i18n";

export interface ConnectionTypeOption<T extends ConnectionTypeId> {
  type: T;
  icon: ReactNode;
  labelKey: TranslationKey;
}

export const ALL_CONNECTION_TYPES: Array<ConnectionTypeOption<ConnectionTypeId>> = [
  { type: "local", icon: <Terminal className="h-4 w-4 connection-icon connection-icon-shell" />, labelKey: "本地终端" },
  { type: "ssh", icon: <Server className="h-4 w-4 connection-icon connection-icon-remote" />, labelKey: "SSH" },
  { type: "rdp", icon: <AppWindow className="h-4 w-4 connection-icon connection-icon-remote" />, labelKey: "Windows 远程" },
  { type: "vnc", icon: <ScreenShare className="h-4 w-4 connection-icon connection-icon-remote" />, labelKey: "VNC" },
  { type: "telnet", icon: <Terminal className="h-4 w-4 connection-icon connection-icon-shell" />, labelKey: "Telnet" },
  { type: "serial", icon: <Usb className="h-4 w-4 connection-icon connection-icon-device" />, labelKey: "串口" },
];

const VISIBLE_CONNECTION_TYPES = IS_MOBILE
  ? ALL_CONNECTION_TYPES.filter((item) => isMobileConnectionType(item.type))
  : ALL_CONNECTION_TYPES;

export function useConnectionTypeSelection(open: boolean, initialType?: ConnectionTypeId) {
  const order = useConnectionTypeOrderStore((state) => state.connectionTypeOrder);
  const options = order
    .map((type) => VISIBLE_CONNECTION_TYPES.find((option) => option.type === type))
    .filter((option) => option !== undefined);
  const defaultType = options.find((option) => option.type === initialType)?.type
    ?? options[0].type;
  const [selection, setSelection] = useState({ open, initialType, type: defaultType });

  // 只在打开或指定入口变化时重选，拖动排序不切换正在填写的表单。
  if (selection.open !== open || selection.initialType !== initialType) {
    setSelection({ open, initialType, type: open ? defaultType : selection.type });
  }

  return {
    options,
    selectedType: selection.type,
    onSelect: (type: ConnectionTypeId) => setSelection({ open, initialType, type }),
  };
}
