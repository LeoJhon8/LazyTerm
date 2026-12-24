import type {
  RDPConfig,
  SessionConnector,
  SSHConfig,
  SshAgentBinding,
  VNCConfig,
  SerialConfig,
  TelnetConfig,
  LocalConfig,
  SessionProtocol,
} from "@/types/terminal";
import { useSettingsStore } from "@/store/settings";
import { LocalConnector } from "@/connectors/LocalConnector";
import { SshConnector, type PtyFontConfig } from "@/connectors/SshConnector";
import { RdpConnector } from "@/connectors/RdpConnector";
import { NativeRdpConnector } from "@/connectors/NativeRdpConnector";
import { VncConnector } from "@/connectors/VncConnector";
import { StreamConnector } from "@/connectors/StreamConnector";
import { resolveRdpBackend } from "@/lib/rdp-backend";
import { resolveRdpCredential, resolveSshCredential, resolveVncCredential } from "@/store/credentials";

export interface SessionCreationData {
  type: SessionProtocol;
  sshBackgroundModeEnabled?: boolean;
  sshAgent?: SshAgentBinding;
  sshTmuxPersistenceEnabled?: boolean;
  sshTmuxSessionName?: string;
  sshTmuxAttachOnly?: boolean;
  sshTmuxRoute?: string;
  cwd?: string;
  title?: string;
  host?: string;
  config?: LocalConfig & {
    host?: string;
    port?: number;
    sshConfig?: SSHConfig;
    rdpConfig?: RDPConfig;
    vncConfig?: VNCConfig;
    serialConfig?: SerialConfig;
    telnetConfig?: TelnetConfig;
  };
}

/**
 * 获取当前字体配置
 * 从 SettingsStore 读取，用于 SSH 连接器初始化 PTY 大小
 */
function getCurrentFontConfig(): PtyFontConfig {
  const { fontFamily, fontSize } = useSettingsStore.getState();
  return { fontFamily, fontSize };
}

/**
 * 根据会话数据创建对应的连接器实例
 */
export function createConnector(
  sessionData: SessionCreationData,
  sessionId: string,
  automaticReconnectFrom?: SessionConnector,
): SessionConnector {
  switch (sessionData.type) {
    case "local":
      return new LocalConnector({
        ...sessionData.config,
        cwd: sessionData.cwd ?? sessionData.config?.cwd,
      });
    case "ssh":
      if (!sessionData.config?.sshConfig) {
        throw new Error("SSH 配置不能为空");
      }

      {
        const config = resolveSshCredential(sessionData.config.sshConfig);
        return new SshConnector({
          config,
          jumpLogin: automaticReconnectFrom instanceof SshConnector
            ? automaticReconnectFrom.getJumpLoginForReconnect()
            : undefined,
          temporaryLogin: automaticReconnectFrom instanceof SshConnector
            ? automaticReconnectFrom.getTemporaryLoginFor(config)
            : undefined,
          fontConfig: getCurrentFontConfig(),
          backgroundModeEnabled: sessionData.sshBackgroundModeEnabled,
          agent: sessionData.sshBackgroundModeEnabled ? sessionData.sshAgent : undefined,
          tmuxPersistenceEnabled: sessionData.sshTmuxPersistenceEnabled,
          logicalSessionKey: sessionId,
          tmuxSessionName: sessionData.sshTmuxSessionName ?? sessionId,
          tmuxAttachOnly: sessionData.sshTmuxAttachOnly,
          tmuxRoute: sessionData.sshTmuxRoute,
        });
      }
    case "rdp":
      if (!sessionData.config?.rdpConfig) {
        throw new Error("RDP 配置不能为空");
      }

      {
        const config = resolveRdpCredential(sessionData.config.rdpConfig);
        const backend = resolveRdpBackend(useSettingsStore.getState().rdpBackend);
        const normalizedConfig = {
          ...config,
          backend,
        };
        return backend === "msrdpax"
          ? new NativeRdpConnector(normalizedConfig)
          : new RdpConnector(normalizedConfig);
      }
    case "vnc":
      if (!sessionData.config?.vncConfig) {
        throw new Error("VNC 配置不能为空");
      }

      return new VncConnector(resolveVncCredential(sessionData.config.vncConfig));
    case "serial":
      if (!sessionData.config?.serialConfig) {
        throw new Error("Serial 配置不能为空");
      }
      return new StreamConnector("serial", sessionData.config.serialConfig);
    case "telnet":
      if (!sessionData.config?.telnetConfig) {
        throw new Error("Telnet 配置不能为空");
      }
      return new StreamConnector("telnet", sessionData.config.telnetConfig);
    default:
      throw new Error(`不支持的连接类型：${sessionData.type}`);
  }
}
