import { notifyAiTerminalInput, publishAiTerminalOutput } from '@/services/aiTerminalBridge';
import { getCurrentLocale } from '@/i18n';
import { assistantOutput } from './assistant';
import { RdpDesktop, VncDesktop } from './remote/desktop';
import { SimulatedStream } from './remote/stream';
import type { SessionCreationData } from '../connectors/ConnectorFactory';
export type { SessionCreationData } from '../connectors/ConnectorFactory';
import type { ITerminalConnector, ConnectionFailure, ConnectionStateEvent, SessionConnector, SSHConfig } from '@/types/terminal';
import { getSshRouteKey } from '@/services/connection/sshLogin';
import { HOME, filesFor, listDirectory, normalizePath } from './filesystem';
import { createShell } from './shell';
import { getBackgroundTask, type Task } from './background-sessions';
import { authorize } from './ssh';

export class PrototypeTerminalConnector implements ITerminalConnector {
  readonly protocol: ITerminalConnector['protocol'];
  isConnected = false;
  private closed = false;
  private handlers = new Set<(event: ConnectionStateEvent) => void>();
  private output: ((data: string) => void) | null = null;
  private pending = '';
  private input = '';
  private escape = '';
  private cwd = HOME;
  private history: string[] = [];
  private historyIndex = 0;
  private host: string;
  private readonly login?: SSHConfig;
  private readonly route: string | null;
  private readonly abort = new AbortController();
  private startup?: string;
  private readonly shell: ReturnType<typeof createShell>;

  private task?: Task;
  private readonly sessionId?: string;
  // Only the automatic replacements of this exact connection inherit its fault.
  transportFailure?: ConnectionFailure;
  constructor(data: SessionCreationData, previous?: SessionConnector, sessionId?: string) {
    this.sessionId = sessionId;
    // A simulated interruption must not submit a draft as a terminal command.
    if (previous instanceof PrototypeTerminalConnector) {
      this.input = previous.input;
      this.transportFailure = previous.transportFailure;
    }
    this.protocol = data.type as ITerminalConnector['protocol'];
    this.host = data.config?.sshConfig?.host || 'local.demo';
    this.login = data.config?.sshConfig;
    this.route = previous instanceof PrototypeTerminalConnector
      ? previous.route : getSshRouteKey(this.login?.proxyId);
    this.startup = data.config?.sshConfig?.startupCommand ?? data.config?.startupCommand;
    this.shell = createShell(this.protocol, text => this.print(text), () => this.prompt(), () => {
      this.isConnected = false;
      this.emit({ phase: 'disconnected', reason: '本地终端进程已退出',
        disconnectCause: data.config?.interactiveStartup ? 'local-exited' : undefined });
    });
  }
  private emit(event: ConnectionStateEvent) { this.handlers.forEach((handler) => handler(event)); }
  private print(data: string) {
    if (this.closed) return;
    if (this.output) this.output(data); else this.pending = (this.pending + data).slice(-65536);
  }
  private prompt() { this.print(`\x1b[32mdemo@${this.host}\x1b[0m:\x1b[34m${this.cwd.replace(HOME, '~')}\x1b[0m$ `); }
  // A log line is output, never shell input. Redraw the unfinished prompt.
  appendLog(line: string) {
    if (this.closed || !this.isConnected || this.shell.busy()) return;
    this.print('\r\x1b[2K' + line + '\r\n');
    this.prompt();
    this.print(this.input);
  }
  getSshRouteKey() { return this.route; }
  async open() {
    this.emit({ phase: 'connecting', stage: 'transport' });
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (this.closed) return;
    if (this.transportFailure) {
      const failure = this.transportFailure;
      this.emit({ phase: 'failed', stage: failure.stage, failure });
      throw failure;
    }
    this.emit({ phase: 'authenticating', stage: 'authentication' });
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (this.closed) return;
    if (this.login) {
      const result = await authorize(this.login, this.route, this.abort.signal);
      if (this.closed) return;
      if (result === 'cancel') {
        this.emit({ phase: 'disconnected', disconnectCause: 'authentication-cancelled' });
        return;
      }
      if (result) {
        this.emit({ phase: 'failed', stage: result.stage, failure: result });
        throw result;
      }
    }
    if (this.host === 'auth-failed.demo') {
      this.emit({ phase: 'failed', stage: 'authentication', failure: {
        code: 'AUTH_REJECTED', category: 'authentication', stage: 'authentication', retryable: false,
        technicalDetails: 'Prototype scenario: authentication rejected',
      } });
      throw new Error('Prototype scenario: authentication rejected');
    }
    this.task = this.sessionId ? getBackgroundTask(this.sessionId) : undefined;
    if (this.task) {
      this.cwd = this.task.cwd;
      this.history = this.task.history;
      this.historyIndex = this.history.length;
    }
    this.isConnected = true;
    this.emit({ phase: 'connected', stage: 'steady', health: 'healthy' });
    this.print('\r\n\x1b[36mLazyTerm Prototype — simulated terminal\x1b[0m\r\nType help for supported commands. No commands run on your computer.\r\n\r\n');
    if (this.task) this.print('Background task since ' + new Date(this.task.started).toLocaleTimeString() + '\r\n');
    this.prompt();
    if (this.input) this.print(this.input);
    else if (this.startup) this.write(this.startup.replace(/\r?\n/g, '\r') + '\r');
  }
  detach(cause: 'agent-detached' | 'agent-ended' | 'tmux-ended') {
    this.closed = true;
    this.abort.abort();
    this.shell.cancel();
    this.isConnected = false;
    this.task = undefined;
    this.emit({ phase: 'disconnected', disconnectCause: cause });
  }
  interrupt(fromCommand = false) {
    if (!this.isConnected || this.closed) return false;
    this.shell.cancel();
    if (!fromCommand) this.print('\r\n');
    this.print('Prototype: connection interrupted; automatic reconnect will follow.\r\n');
    this.isConnected = false;
    this.emit({ phase: 'disconnected', stage: 'steady', failure: {
      code: 'REMOTE_CLOSED', category: 'network', stage: 'steady', retryable: true,
      technicalDetails: 'Prototype disconnection requested',
    } });
    return true;
  }
  close() {
    this.closed = true;
    this.abort.abort();
    this.shell.cancel();
    this.isConnected = false;
    this.emit({ phase: 'closing', stage: 'closing' });
    this.handlers.clear(); this.output = null; this.pending = '';
  }
  onConnectionState(handler: (event: ConnectionStateEvent) => void) {
    this.handlers.add(handler); return () => { this.handlers.delete(handler); };
  }
  async onData(handler: (data: string) => void) {
    this.output = handler;
    if (this.pending) { handler(this.pending); this.pending = ''; }
    return () => { if (this.output === handler) this.output = null; };
  }
  resize(_cols: number, _rows: number) { /* xterm owns the prototype viewport. */ }
  write(data: string | Uint8Array, source?: 'ai') {
    if (!this.isConnected || this.closed) return;
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
    if (source === 'ai') {
      if (text === '\x03') return; // No running shell process to interrupt.
      const zh = getCurrentLocale() === 'zh-CN';
      if (this.input || this.shell.busy()) throw new Error(zh
        ? '请先完成当前命令或清空终端输入。' : 'Finish the current command or clear the input first.');
      const output = assistantOutput(text, this.host);
      if (!output || !this.sessionId) throw new Error(zh
        ? '示例助手不支持此操作。' : 'The sample assistant does not support this action.');
      if (output.visible) {
        this.print(output.visible);
        this.prompt();
      }
      publishAiTerminalOutput(this.sessionId, this, output.result);
      return;
    }
    notifyAiTerminalInput(this, data);
    for (const char of text.replace(/\r\n/g, '\r')) {
      if (!this.isConnected) break;
      if (this.task && char === '\x1d') { this.task.detach(false); return; }
      if (this.shell.busy()) {
        if (char === '\x03') {
          this.shell.cancel();
          this.print('^C\r\n');
          this.prompt();
        }
        continue;
      }
      if (this.escape) {
        this.escape += char;
        if (this.escape === '\x1b[') continue;
        if (/^\x1b\[[0-9;]*$/.test(this.escape)) continue;
        if (this.escape === '\x1b[A' || this.escape === '\x1b[B') {
          this.historyIndex = Math.max(0, Math.min(this.history.length, this.historyIndex + (char === 'A' ? -1 : 1)));
          this.input = this.history[this.historyIndex] ?? '';
          this.print('\r\x1b[2K'); this.prompt(); this.print(this.input);
        }
        this.escape = ''; continue;
      }
      if (char === '\x1b') { this.escape = char; continue; }
      if (char === '\r' || char === '\n') {
        this.print('\r\n'); const command = this.input.trim(); this.input = '';
        if (command) { this.history.push(command); this.historyIndex = this.history.length; this.execute(command); }
        if (this.isConnected && !this.shell.busy()) this.prompt();
      } else if (char === '\x03') { this.input = ''; this.print('^C\r\n'); this.prompt(); }
      else if (char === '\x0c') { this.print('\x1b[2J\x1b[H'); this.prompt(); this.print(this.input); }
      else if (char === '\x7f' || char === '\b') {
        if (this.input) { this.input = Array.from(this.input).slice(0, -1).join(''); this.print('\b \b'); }
      } else if (char >= ' ' && this.input.length < 8192) { this.input += char; this.print(char); }
    }
  }
  private execute(line: string) {
    if (this.task && line === 'exit') { this.task.detach(true); return; }
    if (this.shell.execute(line)) return;
    const [command, ...args] = line.split(/\s+/);
    const path = normalizePath(args.find((arg) => !arg.startsWith('-')) ?? '.', this.cwd);
    const files = filesFor(this.host);
    const out = (value: string) => this.print(value.replace(/\r?\n/g, '\r\n') + '\r\n');
    try {
      switch (command) {
        case 'help': out('help  pwd  ls [-la] [path]  cd [path]  cat <path>  clear\nwhoami  hostname  uname  date  echo  ps  uptime  demo-disconnect\nPaths with spaces, pipelines and arbitrary shell programs are not supported.\nUse the session menu for simulated SFTP uploads/downloads.'); break;
        case 'pwd': out(this.cwd); break;
        case 'ls': out(listDirectory(this.host, path).map((entry) => args.some((arg) => arg.startsWith('-')) ? `${entry.is_dir ? 'drwxr-xr-x' : '-rw-r--r--'} demo demo ${String(entry.size).padStart(6)} ${entry.name}${entry.is_dir ? '/' : ''}` : `${entry.name}${entry.is_dir ? '/' : ''}`).join('\n')); break;
        case 'cd': {
          const next = args.length ? path : HOME;
          if (files.get(next)?.content !== null) throw new Error(`Not a directory: ${next}`);
          this.cwd = next;
          if (this.task) this.task.cwd = next;
          break;
        }
        case 'cat': {
          const content = files.get(path)?.content;
          if (content == null) throw new Error(`Not a file: ${path}`);
          out(content.trimEnd()); break;
        }
        case 'clear': this.print('\x1b[2J\x1b[H'); break;
        case 'whoami': out('demo'); break;
        case 'hostname': out(this.host); break;
        case 'uname': out('Linux demo 6.8.0 x86_64 (simulated)'); break;
        case 'date': out(new Date().toISOString()); break;
        case 'echo': out(args.join(' ')); break;
        case 'uptime': out('09:00:00 up 7 days, 2 users, load average: 0.12, 0.18, 0.09 (simulated)'); break;
        case 'ps': out('USER   PID  %CPU  %MEM COMMAND\ndemo  1024   0.2   1.4 demo-web\ndemo  1025   0.1   0.8 demo-worker'); break;
        case 'demo-disconnect':
          this.interrupt(true);
          break;
        default: out(`Prototype: unsupported command "${command}". Type help.`);
      }
    } catch (error) { out(String(error)); }
  }
}

export function createConnector(
  data: SessionCreationData,
  sessionId: string,
  automaticReconnectFrom?: SessionConnector,
): SessionConnector {
  const { type, config } = data;
  switch (type) {
    case 'local':
    case 'ssh':
      return new PrototypeTerminalConnector(data, automaticReconnectFrom, sessionId);
    case 'rdp':
      if (config?.rdpConfig) return new RdpDesktop(config.rdpConfig.host);
      break;
    case 'vnc':
      if (config?.vncConfig) return new VncDesktop(config.vncConfig.host);
      break;
    case 'telnet':
      if (config?.telnetConfig) return new SimulatedStream(config.telnetConfig);
      break;
    case 'serial':
      if (config?.serialConfig) return new SimulatedStream(config.serialConfig);
      break;
  }
  throw new Error(getCurrentLocale() === 'zh-CN'
    ? '缺少模拟会话配置，请检查连接设置。' : 'Missing simulated session configuration. Check connection settings.');
}
