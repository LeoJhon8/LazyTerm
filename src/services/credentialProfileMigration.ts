import type { RDPConfig, SSHConfig, VNCConfig } from "@/types/terminal";
import { secureConnectionConfig } from "@/store/credentials";
import { useSshProfilesStore, type SessionNode } from "@/store/ssh-profiles";
import { logger } from "@/lib/logger";

let migrationPromise: Promise<void> | null = null;

export function hasInlineProfileCredential(node: SessionNode): boolean {
  if (!node.config || (node.type !== "ssh" && node.type !== "rdp" && node.type !== "vnc")) return false;
  const config = node.config as SSHConfig | RDPConfig | VNCConfig;
  return Boolean(config.password)
    || ("privateKey" in config && Boolean(config.privateKey))
    || ("privateKeyPassphrase" in config && Boolean(config.privateKeyPassphrase));
}

export function migrateProfileCredentials(): Promise<void> {
  if (migrationPromise) return migrationPromise;
  migrationPromise = (async () => {
    const store = useSshProfilesStore.getState();
    for (const node of store.nodes) {
      if (!hasInlineProfileCredential(node)) continue;
      const config = node.config as SSHConfig | RDPConfig | VNCConfig;
      try {
        const secured = await secureConnectionConfig(node.type as "ssh" | "rdp" | "vnc", config);
        if (useSshProfilesStore.getState().nodes.find((current) => current.id === node.id)?.config !== config) continue;
        store.updateNode(node.id, { config: secured });
        logger.info("FE/migration/credentials", `已迁移会话凭据: ${node.name}`);
      } catch (error) {
        logger.error("FE/migration/credentials", `迁移会话凭据失败: ${node.name}`, { error });
      }
    }
  })().finally(() => {
    migrationPromise = null;
  });
  return migrationPromise;
}
