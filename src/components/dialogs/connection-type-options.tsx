import type { ReactNode } from "react";
import { AppWindow, ScreenShare, Server, Terminal, Usb } from "lucide-react";
import { IS_ANDROID, isAndroidConnectionType } from "@/lib/platform";
import type { ConnectionTypeId } from "@/store/connection-type-order";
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

export const VISIBLE_CONNECTION_TYPES: Array<ConnectionTypeOption<ConnectionTypeId>> = IS_ANDROID
  ? ALL_CONNECTION_TYPES.filter((item) => isAndroidConnectionType(item.type))
  : ALL_CONNECTION_TYPES;
