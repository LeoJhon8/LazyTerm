import { isNetworkPort } from "@/lib/network-port";

type SubmitFields =
  | { type: "rdp"; host: string; port: number; username: string }
  | { type: "vnc" | "telnet"; host: string; port: number }
  | { type: "serial"; port: string };

export function canSubmitConnectionForm(fields: SubmitFields): boolean {
  if (fields.type === "serial") return Boolean(fields.port);
  return Boolean(fields.host) && isNetworkPort(fields.port)
    && (fields.type !== "rdp" || Boolean(fields.username));
}
