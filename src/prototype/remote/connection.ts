import type { ConnectionFailure, ConnectionStateEvent, ISessionConnector } from '@/types/terminal';

type Listener = (event: ConnectionStateEvent) => void;

export abstract class SimulatedConnection implements ISessionConnector {
  abstract readonly protocol: 'serial' | 'telnet' | 'rdp' | 'vnc';
  isConnected = false;
  private closed = false;
  private finishDelay?: () => void;
  private listeners = new Set<Listener>();
  private closeHandlers = new Set<() => void>();

  protected readonly target: string;

  constructor(target: string) { this.target = target; }

  onConnectionState(handler: Listener) {
    this.listeners.add(handler);
    return () => { this.listeners.delete(handler); };
  }

  onClose(handler: () => void) {
    this.closeHandlers.add(handler);
    return () => { this.closeHandlers.delete(handler); };
  }

  private emit(event: ConnectionStateEvent) {
    this.listeners.forEach(handler => handler(event));
  }

  private delay(ms: number) {
    return new Promise<void>(resolve => {
      const finish = () => {
        clearTimeout(timer);
        this.finishDelay = undefined;
        resolve();
      };
      const timer = setTimeout(finish, ms);
      this.finishDelay = finish;
    });
  }

  async open() {
    if (this.closed) return;
    this.emit({ phase: 'connecting', stage: 'transport' });
    await this.delay(320);
    if (this.closed) return;
    if (this.protocol === 'rdp' || this.protocol === 'vnc') {
      this.emit({ phase: 'authenticating', stage: 'authentication' });
      await this.delay(280);
      if (this.closed) return;
    }

    const device = this.protocol === 'serial';
    if (device ? this.target.toUpperCase() === 'COM9' : this.target === 'reject.demo') {
      const failure: ConnectionFailure = device
        ? { code: 'DEVICE_BUSY', category: 'device', stage: 'transport', retryable: false,
          technicalDetails: 'Prototype · COM9 is in use' }
        : { code: 'AUTH_REJECTED', category: 'authentication', stage: 'authentication', retryable: false,
          technicalDetails: 'Prototype · reject.demo' };
      this.emit({ phase: 'failed', stage: failure.stage, failure });
      throw failure;
    }
    this.isConnected = true;
    this.emit({ phase: 'connected', stage: 'steady', health: 'healthy' });
    if (this.isConnected) this.ready();
  }

  protected abstract ready(): void;
  protected abstract dispose(): void;

  interrupt() {
    if (this.closed || !this.isConnected) return false;
    this.isConnected = false;
    const device = this.protocol === 'serial';
    this.emit({ phase: 'disconnected', stage: 'steady', failure: {
      code: device ? 'DEVICE_REMOVED' : 'REMOTE_CLOSED', category: device ? 'device' : 'network',
      stage: 'steady', retryable: true, technicalDetails: 'Prototype · interrupted',
    } });
    return true;
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.finishDelay?.();
    this.isConnected = false;
    this.dispose();
    this.emit({ phase: 'closing', stage: 'closing' });
    this.closeHandlers.forEach(handler => handler());
    this.closeHandlers.clear();
    this.listeners.clear();
  }
}
