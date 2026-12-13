import type { ConnectionStateEvent, ITerminalConnector, LocalConfig } from "@/types/terminal";
import { ConnectionStateEmitter } from "./ConnectionStateEmitter";
import { Channel } from "@tauri-apps/api/core";
import { logger } from "@/lib/logger";
import { notifyAiTerminalInput } from "@/services/aiTerminalBridge";
import { invokeTauri, invokeTauriBackground, invokeTauriSerialized } from "@/services/tauri";

export class LocalConnector implements ITerminalConnector {
  public readonly protocol = 'local' as const;
  private config: LocalConfig;
  private closed = false;
  private exited = false;
  private pendingData = "";
  private dataHandler: ((data: string) => void) | null = null;
  private sessionId: string | null = null;
  private startupCommandSessionId: string | null = null;
  private readonly stateEmitter = new ConnectionStateEmitter("FE/connector/local/state");

  constructor(config: LocalConfig) {
    this.config = config;
  }

  get isConnected(): boolean {
    return this.sessionId !== null;
  }

  async open(): Promise<void> {
    this.stateEmitter.emit({ phase: "connecting" });
    try {
      // Bind output before spawning. A short-lived command may exit before the IPC reply.
      const onOutput = new Channel<string | null>((data) => {
        if (this.closed || this.exited) return;
        if (data === null) {
          this.exited = true;
          this.handleDisconnect(true);
        } else if (this.dataHandler) {
          this.dataHandler(data);
        } else {
          this.pendingData = (this.pendingData + data).slice(-1024 * 1024);
        }
      });
      const sessionId = await invokeTauri<string>("create_terminal", {
        onOutput,
        cwd: this.config.cwd,
        shell: this.config.shell,
        admin: this.config.admin,
      }, {
        scope: "FE/connector/local/open",
        logStart: true,
        logSuccess: true,
      });
      if (this.closed) {
        await invokeTauri("close_terminal", { sessionId }, { scope: "FE/connector/local/close" });
        return;
      }
      this.sessionId = sessionId;
      if (this.exited) {
        this.handleDisconnect(true);
        return;
      }
      this.stateEmitter.emit({ phase: "connected" });
      if (this.dataHandler) this.sendStartupCommandOnce();
    } catch (error) {
      logger.error("FE/connector/local/open", "Failed to spawn terminal via Rust", error);
      this.stateEmitter.emit({ phase: "failed", reason: "本地终端启动失败", technicalDetails: String(error) });
      throw error;
    }
  }

  onConnectionState(handler: (event: ConnectionStateEvent) => void): () => void {
    return this.stateEmitter.subscribe(handler);
  }

  async onData(handler: (data: string) => void): Promise<() => void> {
    this.dataHandler = handler;
    if (this.pendingData) {
      handler(this.pendingData);
      this.pendingData = "";
    }
    this.sendStartupCommandOnce();
    return () => {
      if (this.dataHandler === handler) this.dataHandler = null;
    };
  }

  private sendStartupCommandOnce(): void {
    const sessionId = this.sessionId;
    const startupCommand = this.config.startupCommand;
    if (!sessionId || !startupCommand?.trim() || this.startupCommandSessionId === sessionId) {
      return;
    }

    this.startupCommandSessionId = sessionId;
    const normalizedCommand = startupCommand.replace(/\r\n|\n|\r/g, "\r");
    this.write(normalizedCommand.endsWith("\r") ? normalizedCommand : `${normalizedCommand}\r`);
    logger.info("FE/connector/local/startup-command", "本地终端启动命令已发送");
  }

  write(data: string | Uint8Array, source?: "ai"): void {
    if (source !== "ai") notifyAiTerminalInput(this, data);
    if (!this.sessionId) return;
    
    const sessionId = this.sessionId;
    const dataStr = typeof data === 'string' ? data : new TextDecoder().decode(data);
    
    // 3. 将输入发送给 Rust
    invokeTauriSerialized(`local:${sessionId}:write`, "write_to_terminal", {
      sessionId,
      data: dataStr 
    }, {
      scope: "FE/connector/local/write",
    }).catch((error) => {
      logger.error("FE/connector/local/write", "Write failed", error);
      if (this.sessionId === sessionId) {
        this.handleDisconnect();
      }
    });
  }

  resize(cols: number, rows: number): void {
    if (!this.sessionId) return;
    
    // 4. 通知 Rust 调整大小
    invokeTauriSerialized(`local:${this.sessionId}:resize`, "resize_terminal", {
      sessionId: this.sessionId, 
      cols, 
      rows 
    }, {
      scope: "FE/connector/local/resize",
    }).catch((error) => {
      logger.error("FE/connector/local/resize", "Resize failed", error);
      this.handleDisconnect();
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.pendingData = "";
    this.stateEmitter.emit({ phase: "closing" });
    if (this.sessionId) {
      invokeTauriBackground("close_terminal", { sessionId: this.sessionId }, { scope: "FE/connector/local/close" });
      this.sessionId = null;
    }
    this.dataHandler = null;
  }

  private handleDisconnect(terminalExited = false): void {
    if (!this.sessionId) {
      return;
    }

    if (!terminalExited) {
      invokeTauriBackground("close_terminal", { sessionId: this.sessionId }, { scope: "FE/connector/local/close" });
    }
    this.sessionId = null;
    this.stateEmitter.emit({
      phase: "disconnected",
      reason: "本地终端进程已退出",
      disconnectCause: terminalExited && this.config.interactiveStartup ? "local-exited" : undefined,
    });

    this.dataHandler = null;
  }
}
