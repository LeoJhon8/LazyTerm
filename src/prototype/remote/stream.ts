import type { ITerminalConnector, SerialConfig, TelnetConfig } from '@/types/terminal';
import { getCurrentLocale } from '@/i18n';
import { SimulatedConnection } from './connection';

export type Enumeration = 'ports' | 'empty' | 'error';
let nextList: Enumeration = 'ports';

export function choosePorts(value: Enumeration) { nextList = value; }

// Only the first scan changes. Refresh always allows recovery in the same form.
export async function ports() {
  const value = nextList;
  nextList = 'ports';
  await new Promise(resolve => setTimeout(resolve, 240));
  if (value === 'error') throw new Error('Prototype · serial enumeration unavailable');
  return value === 'empty' ? [] : ['COM3', 'COM7', 'COM9'];
}

export class SimulatedStream extends SimulatedConnection implements ITerminalConnector {
  readonly protocol: 'serial' | 'telnet';
  private display?: (text: string) => void;
  private pending = '';
  private input = '';
  private phase: 'login' | 'password' | 'shell' = 'login';
  private demoUser = false;
  private escape = false;
  private readonly config: SerialConfig | TelnetConfig;

  constructor(config: SerialConfig | TelnetConfig) {
    super('host' in config ? config.host : config.port);
    this.config = config;
    this.protocol = 'host' in config ? 'telnet' : 'serial';
  }

  async onData(handler: (text: string) => void) {
    this.display = handler;
    if (this.pending) { handler(this.pending); this.pending = ''; }
    return () => { if (this.display === handler) this.display = undefined; };
  }

  private print(text: string) {
    if (this.display) this.display(text);
    else this.pending = (this.pending + text).slice(-8192);
  }

  protected ready() {
    const zh = getCurrentLocale() === 'zh-CN';
    const c = this.config;
    this.print('\r\n\x1b[36mLazyTerm Prototype · ' + this.protocol.toUpperCase() + ' · ' + this.target + '\x1b[0m\r\n');
    if ('host' in c) {
      this.print(zh ? '模拟登录，请仅输入示例账号和密码 demo / demo。\r\n' : 'Simulated login. Use only demo / demo.\r\n');
    } else {
      this.phase = 'shell';
      this.print([c.baudRate, c.dataBits, c.parity, c.stopBits, c.flowControl].join(' · ') + '\r\n');
      this.print(zh ? '模拟设备已就绪。输入 PING 后回车，或发送任意文本回显。\r\n' : 'Simulated device ready. Enter PING or send a line to echo.\r\n');
    }
    this.prompt();
  }

  private prompt() {
    this.print(this.phase === 'login' ? 'login: ' : this.phase === 'password' ? 'Password: '
      : this.protocol === 'serial' ? 'TX › ' : 'demo@' + this.target + ':~$ ');
  }

  private submit(line: string) {
    if (this.phase === 'login') {
      this.demoUser = line === 'demo';
      this.phase = 'password';
    } else if (this.phase === 'password') {
      if (this.demoUser && line === 'demo') {
        this.phase = 'shell';
        this.print('Welcome, demo. Type help.\r\n');
      } else {
        this.print('Login incorrect · demo / demo\r\n');
        this.phase = 'login';
      }
    } else if (line === 'demo-disconnect') {
      this.interrupt();
    } else if (this.protocol === 'serial') {
      this.print('\x1b[36mRX ‹ ' + (line.trim().toUpperCase() === 'PING' ? 'PONG' : line) + '\x1b[0m\r\n');
    } else if (line.trim()) {
      const [command, ...args] = line.trim().split(/\s+/);
      switch (command) {
        case 'exit': this.phase = 'login'; this.print('Logged out\r\n'); break;
        case 'help': this.print('hostname  whoami  pwd  echo  date  demo-disconnect  exit\r\n'); break;
        case 'hostname': this.print(this.target + '\r\n'); break;
        case 'whoami': this.print('demo\r\n'); break;
        case 'pwd': this.print('/home/demo\r\n'); break;
        case 'date': this.print(new Date().toISOString() + '\r\n'); break;
        case 'echo': this.print(args.join(' ') + '\r\n'); break;
        default: this.print('Prototype · type help\r\n');
      }
    }
    if (this.isConnected) this.prompt();
  }

  resize() { /* The local terminal handles wrapping. */ }

  write(data: string | Uint8Array) {
    const text = typeof data === 'string' ? data : new TextDecoder().decode(data);
    for (const char of text.replace(/\r\n/g, '\r')) {
      if (!this.isConnected) return;
      if (char === '\x1b') { this.escape = true; continue; }
      if (this.escape) { this.escape = !/[a-zA-Z~]/.test(char); continue; }
      if (char === '\r' || char === '\n') {
        const line = this.input;
        this.input = '';
        this.print('\r\n');
        this.submit(line);
      } else if (char === '\x03') {
        this.input = '';
        if (this.phase !== 'shell') this.phase = 'login';
        this.print('^C\r\n');
        this.prompt();
      } else if (char === '\b' || char === '\x7f') {
        if (this.input && this.phase !== 'password') this.print('\b \b');
        this.input = Array.from(this.input).slice(0, -1).join('');
      } else if (char >= ' ' && this.input.length < 4096) {
        this.input += char;
        if (this.phase !== 'password') this.print(char);
      }
    }
  }

  protected dispose() {
    this.display = undefined;
    this.input = this.pending = '';
  }
}
