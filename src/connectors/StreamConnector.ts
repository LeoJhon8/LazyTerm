import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { ConnectionStateEvent, ITerminalConnector, SerialConfig, TelnetConfig } from "@/types/terminal";
import { logger } from "@/lib/logger";
import { invokeTauri, invokeTauriBackground, invokeTauriSerialized } from "@/services/tauri";
import { classifyConnectionFailure } from "@/services/connection/connectionErrors";
import { ConnectionReadinessBarrier } from "@/services/connection/ConnectionReadinessBarrier";
import { ConnectionStateEmitter } from "./ConnectionStateEmitter";

const STREAM_USABLE_CHECKPOINTS = ["identity", "listeners", "backend", "remote"] as const;
const STREAM_PENDING_DATA_LIMIT = 1024 * 1024;

export class StreamConnector implements ITerminalConnector {
  readonly protocol: "serial" | "telnet";
  private readonly config: SerialConfig | TelnetConfig;
  private readonly requestedSessionId: string;
  private readonly readiness = new ConnectionReadinessBarrier();
  private readonly readinessCycle: number;
  private readonly stateEmitter: ConnectionStateEmitter;
  private unlistenFn: UnlistenFn | null = null;
  private sessionId: string | null = null;
  private openPromise: Promise<void> | null = null;
  private closedBeforeConnect = false;
  private disconnected = false;
  private hasReceivedData = false;
  private listenersPromise: Promise<void> | null = null;
  private dataHandler: ((data: string) => void) | null = null;
  private pendingData = "";

  constructor(...args: ["serial", SerialConfig] | ["telnet", TelnetConfig]) {
    [this.protocol, this.config] = args;
    this.requestedSessionId = `${this.protocol}-${crypto.randomUUID()}`;
    this.stateEmitter = new ConnectionStateEmitter(`FE/connector/${this.protocol}/state`);
    this.readinessCycle = this.readiness.begin(["identity"]);
  }

  get isConnected(): boolean {
    return this.sessionId === this.requestedSessionId
      && this.readiness.has(this.readinessCycle, STREAM_USABLE_CHECKPOINTS);
  }

  async open(): Promise<void> {
    if (this.isConnected) {
      return;
    }
    if (!this.openPromise) {
      this.openPromise = this.openSession().finally(() => {
        this.openPromise = null;
      });
    }
    await this.openPromise;
  }

  onConnectionState(handler: (event: ConnectionStateEvent) => void): () => void {
    return this.stateEmitter.subscribe(handler);
  }

  async onData(handler: (data: string) => void): Promise<() => void> {
    await this.ensureEventListeners();
    const pendingData = this.pendingData;
    this.pendingData = "";
    this.dataHandler = handler;
    if (pendingData) {
      handler(pendingData);
    }
    return () => {
      if (this.dataHandler === handler) {
        this.dataHandler = null;
      }
    };
  }

  write(data: string | Uint8Array): void {
    if (!this.isConnected || !this.sessionId) {
      return;
    }

    const sessionId = this.sessionId;
    const text = typeof data === "string" ? data : new TextDecoder().decode(data);
    invokeTauriSerialized(`${this.protocol}:${sessionId}:write`, `write_${this.protocol}`, {
      sessionId,
      data: text,
    }, {
      scope: `FE/connector/${this.protocol}/write`,
    }).catch((error) => {
      logger.error(`FE/connector/${this.protocol}/write`, "Write failed", error);
      if (this.sessionId === sessionId) {
        this.handleDisconnect(error);
      }
    });
  }

  resize(cols: number, rows: number): void {
    if (!this.isConnected || !this.sessionId) {
      return;
    }

    invokeTauriSerialized(`${this.protocol}:${this.sessionId}:resize`, `resize_${this.protocol}`, {
      sessionId: this.sessionId,
      cols,
      rows,
    }, {
      scope: `FE/connector/${this.protocol}/resize`,
    }).catch((error) => {
      logger.error(`FE/connector/${this.protocol}/resize`, "Resize failed", error);
    });
  }

  close(): void {
    this.stateEmitter.emit({ phase: "closing", stage: "closing" });
    this.closedBeforeConnect = true;
    this.readiness.fail(this.readinessCycle, new Error(`${this.protocol} connection closed`));
    invokeTauriBackground(
      `close_${this.protocol}`,
      { sessionId: this.sessionId ?? this.requestedSessionId },
      { scope: `FE/connector/${this.protocol}/close` },
    );
    this.sessionId = null;
    this.cleanupListeners();
    this.pendingData = "";
  }

  private async openSession(): Promise<void> {
    this.stateEmitter.emit({ phase: "connecting", stage: "transport" });
    this.closedBeforeConnect = false;
    this.disconnected = false;
    this.hasReceivedData = false;

    try {
      await this.ensureEventListeners();
      this.readiness.mark(this.readinessCycle, "listeners");
      await this.readiness.waitFor(this.readinessCycle, ["identity", "listeners"]);
      if (this.closedBeforeConnect) {
        throw new Error(`${this.protocol} connection was closed before initialization completed`);
      }

      await invokeTauri(`open_${this.protocol}_session`, {
        sessionId: this.requestedSessionId,
        config: this.config,
      }, {
        scope: `FE/connector/${this.protocol}/open`,
        logStart: true,
        logSuccess: true,
      });

      if (this.closedBeforeConnect || this.disconnected) {
        invokeTauriBackground(`close_${this.protocol}`, { sessionId: this.requestedSessionId }, { scope: `FE/connector/${this.protocol}/close` });
        throw new Error(`${this.protocol} connection was closed before initialization completed`);
      }

      this.sessionId = this.requestedSessionId;
      this.readiness.mark(this.readinessCycle, "backend");
      this.readiness.mark(this.readinessCycle, "remote");
      await this.readiness.waitFor(this.readinessCycle, STREAM_USABLE_CHECKPOINTS);
      this.stateEmitter.emit({
        phase: "connected",
        stage: this.readiness.has(this.readinessCycle, ["first-data"]) ? "steady" : "first-data",
        health: "healthy",
      });
    } catch (error) {
      this.readiness.fail(this.readinessCycle, error);
      this.sessionId = null;
      this.cleanupListeners();
      logger.error(`FE/connector/${this.protocol}/open`, "Failed to open terminal session", error);
      if (!this.closedBeforeConnect && !this.disconnected) {
        const failure = classifyConnectionFailure(this.protocol, error, { stage: "transport" });
        this.stateEmitter.emit({ phase: "failed", stage: failure.stage, reason: this.protocol === "serial" ? "串口连接失败" : "Telnet 连接失败", failure });
      }
      throw error;
    }
  }

  private handleDisconnect(reason: unknown): void {
    if (this.disconnected || this.closedBeforeConnect) {
      return;
    }

    this.disconnected = true;
    this.readiness.fail(this.readinessCycle, reason);
    this.sessionId = null;
    const failure = classifyConnectionFailure(this.protocol, reason, {
      stage: "steady",
      fallbackCode: this.protocol === "serial" ? "DEVICE_REMOVED" : "REMOTE_CLOSED",
    });
    this.stateEmitter.emit({
      phase: "disconnected",
      stage: "steady",
      reason: this.protocol === "serial" ? "串口连接已断开" : "Telnet 连接已断开",
      failure,
    });
    this.cleanupListeners();
  }

  private async ensureEventListeners(): Promise<void> {
    if (this.unlistenFn) {
      return;
    }
    if (!this.listenersPromise) {
      this.listenersPromise = this.setupEventListeners().catch((error) => {
        this.listenersPromise = null;
        this.readiness.fail(this.readinessCycle, error);
        throw error;
      });
    }
    await this.listenersPromise;
  }

  private async setupEventListeners(): Promise<void> {
    const sessionId = this.requestedSessionId;
    let dataUnlisten: UnlistenFn | null = null;
    let closeUnlisten: UnlistenFn | null = null;
    try {
      dataUnlisten = await listen<string>(`${this.protocol}-data-${sessionId}`, (event) => {
        if (!this.hasReceivedData) {
          this.hasReceivedData = true;
          this.readiness.mark(this.readinessCycle, "first-data");
          if (this.isConnected) {
            this.stateEmitter.emit({ phase: "connected", stage: "steady", health: "healthy" });
          }
        }
        if (this.dataHandler) {
          this.dataHandler(event.payload);
        } else {
          this.pendingData = `${this.pendingData}${event.payload}`.slice(-STREAM_PENDING_DATA_LIMIT);
        }
      });
      closeUnlisten = await listen<string>(`${this.protocol}-close-${sessionId}`, (event) => {
        this.handleDisconnect(event.payload || (this.protocol === "serial" ? "Serial device disconnected" : "Remote Telnet connection closed"));
      });
      this.unlistenFn = () => {
        dataUnlisten?.();
        closeUnlisten?.();
      };
      if (this.closedBeforeConnect || this.disconnected) {
        throw new Error(`${this.protocol} connection closed while event listeners were registering`);
      }
    } catch (error) {
      dataUnlisten?.();
      closeUnlisten?.();
      this.unlistenFn = null;
      throw error;
    }
  }

  private cleanupListeners(): void {
    if (this.unlistenFn) {
      this.unlistenFn();
      this.unlistenFn = null;
    }
    this.listenersPromise = null;
    this.dataHandler = null;
  }
}
