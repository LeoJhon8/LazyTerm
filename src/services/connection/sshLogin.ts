import { readTextFile } from "@tauri-apps/plugin-fs";
import { tCurrent } from "@/i18n";
import { isReusableCredential } from "@/lib/credential-vault";
import { IS_ANDROID } from "@/lib/platform";
import { createConnectionFailure } from "@/services/connection/connectionErrors";
import { resolveSshCredential, useCredentialsStore } from "@/store/credentials";
import { useSettingsStore } from "@/store/settings";
import { directJump, isProxyCredential, isSshProxy, proxyCredentialError, sshRouteKey } from "@/lib/ssh-proxy";
import { useSshProfilesStore } from "@/store/ssh-profiles";
import { requestSshPassword, type SshLoginChoice } from "@/store/ssh-password-prompt";
import type { SSHConfig } from "@/types/terminal";

export function needsSshLogin(config: SSHConfig): boolean {
  return config.authType === "password" && !config.password;
}

export interface JumpLogin {
  key?: string;
  choice?: SshLoginChoice;
}

function jumpLoginKey(proxyId: string, profileId: string, jump: SSHConfig) {
  return JSON.stringify([proxyId, profileId, jump.host, jump.port, jump.username]);
}

// Empty is direct. A broken reference must never match an earlier route.
export function getSshRouteKey(proxyId?: string, temporary?: JumpLogin): string | null {
  if (proxyId === undefined) return "";
  const { proxies, nodes } = useSshProfilesStore.getState();
  const proxy = proxies.find((item) => item.id === proxyId);
  if (!isSshProxy(proxy)) return null;
  if (proxy.kind === "jump") {
    const jump = directJump(nodes.find((node) => node.id === proxy.profileId));
    if (!jump) return null;
    const resolved = resolveSshCredential(jump);
    const choice = temporary?.choice;
    const useTemporaryUser = choice && "credentialId" in choice && needsSshLogin(resolved)
      && temporary.key === jumpLoginKey(proxy.id, proxy.profileId, resolved);
    return sshRouteKey(proxy, jump, useTemporaryUser ? choice.username : resolved.username);
  }
  if (!proxy.credentialId) return sshRouteKey(proxy, proxy);
  const vault = useCredentialsStore.getState();
  const credential = vault.getCredential(proxy.credentialId);
  if (!isProxyCredential(credential, vault.status === "unlocked") || proxyCredentialError(proxy.kind, credential)) return null;
  return sshRouteKey(proxy, proxy, credential?.username);
}

export async function prepareSshProxy(target: SSHConfig, signal: AbortSignal, temporary?: JumpLogin) {
  if (target.proxyId === undefined) return { proxy_route: undefined, proxy: undefined };
  const { proxies, nodes } = useSshProfilesStore.getState();
  const proxy = proxies.find((item) => item.id === target.proxyId);
  if (!isSshProxy(proxy)) throw new Error("SSH_PROXY_INVALID");
  const { id: proxyId, kind } = proxy;
  if (proxy.kind === "jump") {
    const direct = directJump(nodes.find((node) => node.id === proxy.profileId));
    if (!direct || (direct.host.trim().toLowerCase() === target.host.trim().toLowerCase() && direct.port === target.port)) {
      throw new Error("SSH_PROXY_INVALID");
    }
    const jump = resolveSshCredential(direct);
    const key = jumpLoginKey(proxyId, proxy.profileId, jump);
    let login: SshLoginChoice | undefined;
    if (needsSshLogin(jump)) {
      const choice = temporary?.key === key && temporary.choice
        ? temporary.choice : await requestSshPassword(jump, signal, true);
      if (!choice || signal.aborted) return null;
      if (temporary) Object.assign(temporary, { key, choice });
      login = choice;
    }
    const config = await prepareSshConnectConfig(jump, login).catch(() => {
      throw new Error("SSH_PROXY_CREDENTIAL");
    });
    return {
      proxy_route: sshRouteKey(proxy, config, config.username),
      proxy: {
        kind,
        config: { ...config, keep_alive: jump.keepAlive, keep_alive_interval: jump.keepAliveInterval },
      },
    };
  }

  let auth;
  if (proxy.credentialId) {
    const vault = useCredentialsStore.getState();
    const credential = vault.getCredential(proxy.credentialId);
    if (vault.status !== "unlocked" || !credential || !isProxyCredential(credential, true)) {
      throw new Error("SSH_PROXY_CREDENTIAL");
    }
    const error = proxyCredentialError(proxy.kind, credential);
    if (error) throw new Error(error);
    auth = { username: credential.username, password: credential.password };
  }
  return { proxy_route: sshRouteKey(proxy, proxy, auth?.username), proxy: { kind, host: proxy.host, port: proxy.port, auth } };
}

export async function prepareSshConnectConfig(config: SSHConfig, login?: SshLoginChoice) {
  let loginConfig = config;
  if (login && "credentialId" in login) {
    const vault = useCredentialsStore.getState();
    const credential = vault.getCredential(login.credentialId);
    if (vault.status !== "unlocked" || !credential || !isReusableCredential(credential)) {
      throw createConnectionFailure("AUTH_REJECTED", tCurrent("所选凭据不可用，请重新选择。"), "authentication");
    }
    loginConfig = resolveSshCredential({ ...config, credentialId: credential.id, username: login.username });
  } else if (login && "authType" in login) {
    loginConfig = { ...config, ...login, password: undefined, credentialId: undefined };
  } else if (login) {
    loginConfig = { ...config, password: login.password };
  }

  if (IS_ANDROID && loginConfig.authType === "privateKey" && loginConfig.privateKeyPath?.startsWith("content://")) {
    try {
      const privateKey = loginConfig.privateKey || await readTextFile(loginConfig.privateKeyPath);
      loginConfig = { ...loginConfig, privateKeyPath: undefined, privateKey };
    } catch {
      throw createConnectionFailure("AUTH_REJECTED", tCurrent("无法读取凭据中的私钥文件，请重新选择。"), "authentication");
    }
  }

  const password = loginConfig.authType === "password" ? loginConfig.password : undefined;
  return {
    host: config.host,
    port: config.port,
    username: loginConfig.username,
    password: password || undefined,
    authenticate_without_password: Boolean(login && loginConfig.authType === "password" && !password),
    private_key_path: loginConfig.authType === "privateKey" ? loginConfig.privateKeyPath : undefined,
    private_key: loginConfig.authType === "privateKey" ? loginConfig.privateKey : undefined,
    private_key_passphrase: loginConfig.authType === "privateKey" ? loginConfig.privateKeyPassphrase : undefined,
    ready_timeout: config.readyTimeout,
    auto_update_changed_host_keys: useSettingsStore.getState().autoUpdateChangedSshHostKeys,
  };
}
