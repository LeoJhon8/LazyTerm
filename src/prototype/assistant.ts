import { getCurrentLocale } from '@/i18n';

export const endpoint = 'https://assistant.invalid/v1';
const label = (zh: string, en: string) => getCurrentLocale() === 'zh-CN' ? zh : en;
const code = (body: string) => '\n\n~~~sh\n' + body + '\n~~~\n\n';

export function reply(short: boolean) {
  return short
    ? label('**示例回复**　查看当前模拟主机名。', '**Sample reply** · Show the simulated host name.') + code('hostname')
    : label('### 确认工作位置\n\n先看当前目录。', '### Check your workspace\n\nStart with the current directory.') +
      code('pwd') +
      label('再核对主机和登录用户。', 'Then check the host and login name.') + code('hostname\nwhoami') +
      label('**示例回复**　插入多行内容前会显示目标和预览。最后一行留在输入区。', '**Sample reply** · Review the destination and text before inserting multiple lines. The last line remains at the prompt.');
}

function stream(text: string, signal: AbortSignal | null | undefined, interval: number) {
  const encoder = new TextEncoder();
  let timer: number;
  let stop: () => void;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      let offset = 0;
      const abort = () => {
        stop();
        controller.error(new DOMException('Interrupted', 'AbortError'));
      };
      stop = () => {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
      };
      if (signal?.aborted) return abort();
      signal?.addEventListener('abort', abort, { once: true });
      function next() {
        const content = text.slice(offset, offset + 4);
        if (!content) {
          stop();
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
          return;
        }
        offset += content.length;
        const chunk = JSON.stringify({ choices: [{ delta: { content } }] });
        controller.enqueue(encoder.encode('data: ' + chunk + '\n\n'));
        timer = window.setTimeout(next, interval);
      }
      timer = window.setTimeout(next, 350);
    },
    cancel() { stop(); },
  });
  return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
}

// The prototype HTTP adapter never forwards requests. Only the three local
// profiles have replies. No user text is interpreted as a shell action.
export async function completion(url: string, init: RequestInit) {
  if (url !== endpoint + '/chat/completions' || init.method !== 'POST' || typeof init.body !== 'string') {
    throw new Error(label('仅可使用内置示例接口。', 'Only the built-in sample endpoint is available.'));
  }
  const { model, messages } = JSON.parse(init.body) as {
    model: string; messages: { role: string; content: string }[];
  };
  if (model !== 'guide' && model !== 'quick') {
    const message = label('示例模型不可用。切回 Demo · guide 后重新生成。', 'Sample unavailable. Select Demo · guide and regenerate.');
    return Response.json({ error: { message } }, { status: 503 });
  }
  if (messages[0]?.role === 'system' && messages[0].content.startsWith('You operate one user-authorized terminal')) {
    const action = messages.some(message => message.role === 'assistant')
      ? { type: 'complete', explanation: label('已在绑定的模拟终端查看主机名。', 'Host name checked on the bound simulated terminal.') }
      : { type: 'command', command: 'hostname', risk: 'read', explanation: label('仅读取所选模拟终端的主机名。', 'Read the host name of the selected simulated terminal.') };
    return stream(JSON.stringify(action), init.signal, 75);
  }
  return stream(reply(model === 'quick'), init.signal, 120);
}

// Acknowledge the shared POSIX / PowerShell handshake on the terminal bridge.
// Only the fixed hostname action has visible output. Never evaluate the wrapper.
export function assistantOutput(input: string, host: string) {
  const marker = /'(LT_[0-9a-f]{16})'[ +]'([0-9a-f]{16})_BEGIN'/.exec(input);
  const command = /(?:eval |ScriptBlock\]::Create\()'(:|\$null|hostname)'/.exec(input)?.[1];
  if (!marker || !command) return;
  const id = marker[1] + marker[2];
  const output = command === 'hostname' ? host : '';
  return {
    visible: output ? 'hostname\r\n' + output + '\r\n' : '',
    result: '\r\n' + id + '_BEGIN\r\n' + output + '\r\n' + id + '_END:0\r\n',
  };
}
