import { readTextFile } from "@tauri-apps/plugin-fs";
import { tCurrent } from "@/i18n";
import { isReusableCredential } from "@/lib/credential-vault";
import { IS_ANDROID } from "@/lib/platform";
import { createConnectionFailure } from "@/services/connection/connectionErrors";
import { resolveSshCredential, useCredentialsStore } from "@/store/credentials";
import { useSettingsStore } from "@/store/settings";
import type { SshLoginChoice } from "@/store/ssh-password-prompt";
import type { SSHConfig } from "@/types/terminal";

export function needsSshLogin(config: SSHConfig): boolean {
  return config.authType === "password" && !config.password;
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
