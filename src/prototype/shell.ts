import { useSettingsStore } from '@/store/settings';
import type { SessionProtocol } from '@/types/terminal';

// Pass the same OSC events as an integrated SSH shell to the terminal.
// The existing tracker owns eligibility, timing, suppression and delivery.
export function createShell(
  protocol: SessionProtocol,
  print: (text: string) => void,
  prompt: () => void,
  exit: () => void,
) {
  let timer: number | undefined;
  function cancel() {
    window.clearTimeout(timer);
    timer = undefined;
  }

  return {
    busy: () => timer !== undefined,
    cancel,
    execute(line: string) {
      if (line === 'help') {
        print('demo-logs  demo-wait  ' + (protocol === 'local' ? 'exit' : 'demo-notify') + '\r\n');
        return false;
      }
      if (line === 'exit' && protocol === 'local') {
        exit();
        return true;
      }
      if (line === 'demo-notify' && protocol === 'ssh') {
        print('\x1b]9;Prototype: SSH report ready\x07');
        return true;
      }
      if (line === 'demo-logs') {
        const lines = Array.from({ length: 600 }, (_, i) =>
          String(i + 1).padStart(4, '0') + (i % 37 === 0
            ? '  \x1b[33mWARN\x1b[0m  worker  retry scheduled'
            : '  \x1b[32mINFO\x1b[0m  gateway  GET /health  200'));
        print(lines.join('\r\n') + '\r\n');
        return true;
      }
      if (line !== 'demo-wait') return false;
      const seconds = useSettingsStore.getState().longCommandThresholdMinutes * 60 + 2;
      print('Simulated report (' + seconds + 's). Ctrl+C to stop.\r\n\x1b]633;C\x07');
      timer = window.setTimeout(() => {
        timer = undefined;
        print('Report ready.\r\n\x1b]633;D;0\x07');
        prompt();
      }, seconds * 1000);
      return true;
    },
  };
}
