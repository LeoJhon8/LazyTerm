import { isProxyCredential, proxyCredentialError, type SshProxy } from "@/lib/ssh-proxy";
import { useCredentialsStore } from "@/store/credentials";

export function resolveProxyAuth(proxy: Exclude<SshProxy, { kind: "jump" }>) {
  if (!proxy.credentialId) return undefined;
  const vault = useCredentialsStore.getState();
  const credential = vault.getCredential(proxy.credentialId);
  if (vault.status !== "unlocked" || !credential?.username || !credential.password || !isProxyCredential(credential, true)) {
    throw new Error("SSH_PROXY_CREDENTIAL");
  }
  const error = proxyCredentialError(proxy.kind, credential);
  if (error) throw new Error(error);
  return { username: credential.username, password: credential.password };
}
