import { isReusableCredential } from "@/lib/credential-vault";
import type { Credential } from "@/types/credential";
import { isNetworkPort } from "@/lib/network-port";
import type { SessionNode } from "@/store/ssh-profiles";
import type { SSHConfig } from "@/types/terminal";

export type SshProxy = { id: string; name: string } & (
  | { kind: "http" | "socks5"; host: string; port: number; credentialId?: string }
  | { kind: "jump"; profileId: string }
);

export function isProxyId(value: unknown): value is string {
  return typeof value === "string" && !!value.trim() && !value.includes("\0");
}

export function isProxyHost(host: string): boolean {
  if (!host || /[\s/@?#\\\x00-\x1f]/.test(host) || new TextEncoder().encode(host).length > 255) return false;
  if (!host.includes(":")) return !/[\[\]]/.test(host);
  try {
    const address = host.startsWith("[") ? host : "[" + host + "]";
    return new URL("http://" + address).hostname.startsWith("[") && address.endsWith("]");
  } catch {
    return false;
  }
}

export function isSshProxy(value: unknown): value is SshProxy {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  if (!isProxyId(p.id) || typeof p.name !== "string" || !p.name.trim()) return false;
  const fields = p.kind === "jump" ? ["profileId"] : ["host", "port", "credentialId"];
  if (Object.keys(p).some((key) => !["id", "name", "kind", ...fields].includes(key))) return false;
  if (p.kind === "jump") return isProxyId(p.profileId);
  return (p.kind === "socks5" || p.kind === "http") && isNetworkPort(p.port)
    && typeof p.host === "string" && isProxyHost(p.host)
    && (p.credentialId === undefined || isProxyId(p.credentialId));
}

export function isProxyCredential(credential: Credential | undefined, unlocked: boolean): boolean {
  return !!credential && isReusableCredential(credential) && credential.type === "password"
    && !!credential.username && (!unlocked || !!credential.password);
}

export function proxyCredentialError(kind: "socks5" | "http", credential?: Credential) {
  if (!credential) return;
  if (kind === "http") {
    if (credential.username?.includes(":")) return "SSH_PROXY_HTTP_USERNAME";
  } else {
    const encoder = new TextEncoder();
    if ([credential.username, credential.password].some((value) => value !== undefined
      && (value.length === 0 || encoder.encode(value).length > 255))) return "SSH_PROXY_SOCKS_LENGTH";
  }
}

// This identity can reach local tmux caches. Never include passwords or private keys.
export function sshRouteKey(proxy: SshProxy, endpoint: { host: string; port: number }, username = "") {
  return JSON.stringify([proxy.id, proxy.kind, endpoint.host.trim().toLowerCase(), endpoint.port, username]);
}

export function directJump(node: SessionNode | undefined): SSHConfig | undefined {
  if (node?.type !== "ssh" || !node.config || !("authType" in node.config)) return;
  const config = node.config as SSHConfig;
  if (config.proxyId === undefined && typeof config.host === "string" && isProxyHost(config.host) && isNetworkPort(config.port)) return config;
}
