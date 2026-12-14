import { AppWindow, ScreenShare, Server, Terminal, Usb, type LucideIcon } from "lucide-react";
import type { SessionProtocol } from "@/types/terminal";
import { cn } from "@/lib/utils";

const sessionIcons = {
  ssh: [Server, "connection-icon-remote"],
  rdp: [AppWindow, "connection-icon-remote"],
  vnc: [ScreenShare, "connection-icon-remote"],
  serial: [Usb, "connection-icon-device"],
  telnet: [Terminal, "connection-icon-shell"],
  local: [Terminal, "connection-icon-shell"],
} satisfies Record<SessionProtocol, [LucideIcon, string]>;

export function SessionIcon({ type, className }: { type: SessionProtocol; className?: string }) {
  const [Icon, tone] = sessionIcons[type];
  return <Icon aria-hidden="true" className={cn("connection-icon", tone, className)} />;
}
