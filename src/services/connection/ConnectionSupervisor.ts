import type {
  ConnectionFailure,
  ConnectionStateEvent,
  SessionConnector,
  SessionProtocol,
} from "@/types/terminal";
import { logger } from "@/lib/logger";
import { normalizeConnectionStateEvent } from "@/connectors/ConnectionStateEmitter";
import { classifyConnectionFailure } from "./connectionErrors";

const RECONNECT_START_INTERVAL_MS = 100;
const STABLE_CONNECTION_RESET_MS = 30_000;
const INITIAL_RETRY_DELAYS_MS = [500, 1_000] as const;
const RECONNECT_DELAYS_MS = [500, 1_000, 2_000] as const;
const LOCAL_STABLE_MS = 5_000;
const LOCAL_RESTART_DELAYS_MS = [500, 1_000, 2_000] as const;

export interface RegisterConnectionOptions {
  sessionId: string;
  protocol: SessionProtocol;
  connector: SessionConnector;
  initialAttempt: number;
  reconnecting: boolean;
  preserveRetryCount?: boolean;
  restartLocalOnDisconnect?: boolean;
  onState: (event: ConnectionStateEvent) => void;
  onReconnect: () => Promise<void>;
}

interface ManagedConnection extends RegisterConnectionOptions {
  generation: number;
  attempt: number;
  attemptCounted: boolean;
  failureReported: boolean;
  hasConnected: boolean;
  retryCount: number;
  localConnectedAt?: number;
  retryTimer: number | null;
  stableTimer: number | null;
  unsubscribe: () => void;
}

export class ConnectionSupervisor {
  private readonly entries = new Map<string, ManagedConnection>();
  private readonly generations = new Map<string, number>();
  private readonly pendingReconnects = new Set<ManagedConnection>();
  private nextReconnectAt = 0;
  private drainTimer: number | null = null;
  private networkOnline = typeof navigator === "undefined" ? true : navigator.onLine;

  constructor() {
    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
      window.addEventListener("offline", this.handleOffline);
      document.addEventListener("visibilitychange", this.handleVisibilityChange);
    }
  }

  register(options: RegisterConnectionOptions): number {
    const previous = this.entries.get(options.sessionId);
    const generation = (this.generations.get(options.sessionId) ?? 0) + 1;
    this.generations.set(options.sessionId, generation);

    if (previous) {
      this.cleanupEntry(previous, false);
    }

    const entry: ManagedConnection = {
      ...options,
      generation,
      attempt: options.initialAttempt,
      attemptCounted: false,
      failureReported: false,
      hasConnected: options.preserveRetryCount !== false && previous?.hasConnected === true,
      retryCount: options.preserveRetryCount === false ? 0 : (previous?.retryCount ?? 0),
      retryTimer: null,
      stableTimer: null,
      unsubscribe: () => undefined,
    };

    this.entries.set(options.sessionId, entry);
    const unsubscribe = options.connector.onConnectionState((event) => {
      this.handleConnectorState(options.sessionId, generation, event);
    });

    if (this.isCurrent(options.sessionId, generation)) {
      entry.unsubscribe = unsubscribe;
    } else {
      unsubscribe();
    }

    return generation;
  }

  unregister(sessionId: string): void {
    const entry = this.entries.get(sessionId);
    if (entry) {
      this.cleanupEntry(entry, true);
      this.entries.delete(sessionId);
    }
    this.generations.set(sessionId, (this.generations.get(sessionId) ?? 0) + 1);
  }

  isCurrent(sessionId: string, generation: number): boolean {
    return this.entries.get(sessionId)?.generation === generation;
  }

  getGeneration(sessionId: string): number | undefined {
    return this.entries.get(sessionId)?.generation;
  }

  hasReportedFailure(sessionId: string, generation: number): boolean {
    const entry = this.entries.get(sessionId);
    return entry?.generation === generation && entry.failureReported;
  }

  resetRetryState(sessionId: string): void {
    const entry = this.entries.get(sessionId);
    if (!entry) {
      return;
    }

    this.clearRetryTimer(entry);
    this.pendingReconnects.delete(entry);
    entry.retryCount = 0;
    entry.hasConnected = false;
  }

  reportFailure(
    sessionId: string,
    generation: number,
    error: unknown,
    phase: "failed" | "disconnected" = "failed",
  ): void {
    if (!this.isCurrent(sessionId, generation)) {
      return;
    }
    this.handleConnectorState(sessionId, generation, {
      phase,
      stage: phase === "failed" ? "transport" : "steady",
      technicalDetails: error instanceof Error ? error.message : String(error),
    });
  }

  private handleConnectorState(
    sessionId: string,
    generation: number,
    sourceEvent: ConnectionStateEvent,
  ): void {
    const entry = this.entries.get(sessionId);
    if (!entry || entry.generation !== generation) {
      return;
    }

    let event = normalizeConnectionStateEvent(sourceEvent);
    if (entry.restartLocalOnDisconnect && event.phase === "disconnected" && !event.disconnectCause) {
      if (this.scheduleLocalRestart(entry)) return;
      // Leave the last process output visible and offer the same manual restart as interactive shells.
      event = { ...event, disconnectCause: "local-exited", retryAttempt: entry.retryCount };
    }
    if (event.phase === "disconnected" && event.disconnectCause) {
      this.clearRetryTimer(entry);
      this.clearStableTimer(entry);
      this.pendingReconnects.delete(entry);
      entry.reconnecting = false;
      entry.onState({
        ...event,
        failure: undefined,
        terminal: true,
        generation,
        attempt: entry.attempt,
      });
      return;
    }
    if (entry.reconnecting && event.phase === "idle") {
      return;
    }
    if (!entry.attemptCounted && event.phase !== "idle" && event.phase !== "closing") {
      entry.attempt += 1;
      entry.attemptCounted = true;
    }

    if (entry.reconnecting && (event.phase === "connecting" || event.phase === "authenticating")) {
      event = {
        ...event,
        phase: "reconnecting",
        health: "degraded",
      };
    }

    if (event.phase === "connecting" || event.phase === "authenticating" || event.phase === "connected") {
      entry.failureReported = false;
    } else if (event.phase === "failed" || event.phase === "disconnected") {
      entry.failureReported = true;
    }

    let failure = event.failure;
    if (!failure && (event.phase === "failed" || event.phase === "disconnected")) {
      failure = classifyConnectionFailure(
        entry.protocol,
        event.technicalDetails ?? event.reason ?? "Remote connection closed",
        {
          stage: event.stage,
          fallbackCode: event.phase === "disconnected" ? "REMOTE_CLOSED" : "UNKNOWN",
        },
      );
    }

    const normalizedEvent: ConnectionStateEvent = {
      ...event,
      failure,
      generation,
      attempt: entry.attempt,
      retryAttempt: entry.reconnecting && entry.retryCount > 0 ? entry.retryCount : undefined,
      retryPending: false,
      terminal: false,
      technicalDetails: event.technicalDetails ?? failure?.technicalDetails,
    };

    if (normalizedEvent.phase === "connected") {
      // Initial retries do not consume the recovery budget. Subsequent short
      // reconnects still need a stable connection before resetting the count.
      if (!entry.hasConnected && this.isRemoteProtocol(entry.protocol)) {
        entry.hasConnected = true;
        entry.retryCount = 0;
      }
      entry.reconnecting = false;
      this.clearRetryTimer(entry);
      this.pendingReconnects.delete(entry);
      if (entry.restartLocalOnDisconnect) entry.localConnectedAt = performance.now();
      else this.scheduleStableReset(entry);
    } else if (normalizedEvent.phase === "reconnecting") {
      this.clearStableTimer(entry);
    } else if (normalizedEvent.phase === "failed" || normalizedEvent.phase === "disconnected") {
      this.clearStableTimer(entry);
    }

    if (
      (normalizedEvent.phase === "failed" || normalizedEvent.phase === "disconnected")
      && failure
    ) {
      if (this.scheduleReconnect(entry, failure)) {
        return;
      }
      entry.onState({
        ...normalizedEvent,
        terminal: true,
      });
      return;
    }

    entry.onState(normalizedEvent);
  }

  private scheduleLocalRestart(entry: ManagedConnection): boolean {
    if (entry.retryTimer !== null) return true;
    // An exit before the create_terminal reply also counts as a short-lived process.
    const stable = entry.localConnectedAt !== undefined && performance.now() - entry.localConnectedAt >= LOCAL_STABLE_MS;
    if (stable) entry.retryCount = 0;
    const delay = stable ? 0 : LOCAL_RESTART_DELAYS_MS[entry.retryCount];
    if (delay === undefined) return false;
    if (!stable) entry.retryCount += 1;
    entry.reconnecting = true;
    entry.retryTimer = window.setTimeout(() => {
      entry.retryTimer = null;
      if (!this.isCurrent(entry.sessionId, entry.generation) || entry.connector.isConnected) return;
      void entry.onReconnect().catch((error: unknown) => {
        logger.error("FE/connection-supervisor/local", "Failed to restart local terminal", { error });
      });
    }, delay);
    entry.onState({
      phase: "reconnecting",
      stage: "transport",
      health: "degraded",
      terminal: false,
      generation: entry.generation,
      attempt: entry.attempt,
      retryPending: !stable,
      retryAttempt: stable ? undefined : entry.retryCount,
      retryAt: stable ? undefined : Date.now() + delay,
    });
    return true;
  }

  private scheduleReconnect(entry: ManagedConnection, failure: ConnectionFailure): boolean {
    if (!this.isRemoteProtocol(entry.protocol) || !failure.retryable) {
      return false;
    }

    if (entry.retryTimer !== null || this.pendingReconnects.has(entry)) {
      return true;
    }

    const delays = entry.hasConnected ? RECONNECT_DELAYS_MS : INITIAL_RETRY_DELAYS_MS;
    const delayMs = delays[entry.retryCount];
    if (delayMs === undefined) return false;
    entry.retryCount += 1;
    entry.reconnecting = true;

    if (this.requiresNetwork(entry.protocol) && !this.networkOnline) {
      this.pendingReconnects.add(entry);
      this.reportRetryWait(entry);
      return true;
    }

    entry.retryTimer = window.setTimeout(() => {
      entry.retryTimer = null;
      if (!this.isCurrent(entry.sessionId, entry.generation)) return;
      this.pendingReconnects.add(entry);
      this.drainReconnectQueue();
    }, delayMs);
    this.reportRetryWait(entry, Date.now() + delayMs);
    return true;
  }

  private reportRetryWait(entry: ManagedConnection, retryAt?: number): void {
    entry.onState({
      phase: "reconnecting",
      stage: "transport",
      health: "degraded",
      terminal: false,
      generation: entry.generation,
      attempt: entry.attempt,
      retryAttempt: entry.retryCount,
      retryPending: true,
      retryAt,
    });
  }

  // Space out starts in FIFO order, without holding a slot during network
  // timeouts, credential prompts or session setup in another tab.
  private drainReconnectQueue(): void {
    if (this.drainTimer !== null) return;
    for (const entry of this.pendingReconnects) {
      if (!this.networkOnline && this.requiresNetwork(entry.protocol)) continue;
      const remaining = this.nextReconnectAt - performance.now();
      if (remaining > 0) {
        this.drainTimer = window.setTimeout(() => {
          this.drainTimer = null;
          this.drainReconnectQueue();
        }, Math.ceil(remaining));
        return;
      }
      this.pendingReconnects.delete(entry);
      if (!this.isCurrent(entry.sessionId, entry.generation)) continue;
      this.nextReconnectAt = performance.now() + RECONNECT_START_INTERVAL_MS;
      void entry.onReconnect().catch((error) => {
        logger.error("FE/connection-supervisor/reconnect", "Automatic reconnect failed", {
          sessionId: entry.sessionId,
          error,
        });
      });
    }
  }

  private scheduleStableReset(entry: ManagedConnection): void {
    this.clearStableTimer(entry);
    entry.stableTimer = window.setTimeout(() => {
      if (this.isCurrent(entry.sessionId, entry.generation)) {
        entry.retryCount = 0;
      }
      entry.stableTimer = null;
    }, STABLE_CONNECTION_RESET_MS);
  }

  private cleanupEntry(entry: ManagedConnection, clearRetryState: boolean): void {
    entry.unsubscribe();
    this.clearRetryTimer(entry);
    this.clearStableTimer(entry);
    this.pendingReconnects.delete(entry);
    if (clearRetryState) {
      entry.retryCount = 0;
    }
  }

  private clearRetryTimer(entry: ManagedConnection): void {
    if (entry.retryTimer !== null) {
      window.clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }
  }

  private clearStableTimer(entry: ManagedConnection): void {
    if (entry.stableTimer !== null) {
      window.clearTimeout(entry.stableTimer);
      entry.stableTimer = null;
    }
  }

  private isRemoteProtocol(protocol: SessionProtocol): boolean {
    return protocol === "ssh"
      || protocol === "rdp"
      || protocol === "vnc"
      || protocol === "serial"
      || protocol === "telnet";
  }

  private requiresNetwork(protocol: SessionProtocol): boolean {
    return protocol !== "serial" && protocol !== "local";
  }

  private readonly handleOnline = () => {
    this.networkOnline = true;
    for (const entry of this.pendingReconnects) {
      if (this.requiresNetwork(entry.protocol)) this.reportRetryWait(entry, Date.now());
    }
    this.drainReconnectQueue();
  };

  private readonly handleOffline = () => {
    this.networkOnline = false;
    for (const entry of this.entries.values()) {
      if (!this.requiresNetwork(entry.protocol)) continue;
      if (entry.retryTimer === null && !this.pendingReconnects.has(entry)) continue;
      this.clearRetryTimer(entry);
      this.pendingReconnects.add(entry);
      this.reportRetryWait(entry);
    }
  };

  private readonly handleVisibilityChange = () => {
    if (document.visibilityState === "visible") {
      this.drainReconnectQueue();
    }
  };
}
