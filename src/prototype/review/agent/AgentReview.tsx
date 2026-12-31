import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { FlaskConical, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IS_ANDROID } from '@/lib/platform';
import { useLabel } from '../operations/controls';
import { CommandDesk } from './CommandDesk';
import { Hosts } from './Hosts';
import './agent.css';

const scenes = [
  ['17', '普通 SSH 自动增强', 'Ordinary SSH', '切换 Agent 状态，核对两个普通标签的命令与断线行为。', 'Change Agent availability or disconnect one of two ordinary tabs.'],
  ['14', '编辑与提交', 'Command entry', '试试多行命令、召回再编辑和交互输入。示例不会执行。', 'Edit a multiline command, recall it or try interactive input. Nothing runs.'],
  ['15', '时间线定位', 'Timeline', '重复执行同一命令，点击左侧时间定位每次执行，对比历史记录。', 'Repeat a command, click the time on the left to locate each run and compare history.'],
  ['16', '通知与分离', 'Notifications', '模拟耗时、退出结果或程序通知。试试分离后完成，再恢复。', 'Simulate duration, exit or an app alert. Try finishing while detached.'],
  ['08', '宿主能力', 'Host capabilities', '比较同一台机器上的不同宿主，刷新查看不可读状态。', 'Compare different hosts on one machine. Try an unavailable status.'],
  ['09', '管理与限制', 'Management limits', '尝试重命名或结束，比较不支持和未知的处理。', 'Rename or end a session. Compare unsupported and unknown capabilities.'],
  ['10', '更新与兼容', 'Upgrade', '确认替换后新建会话，对比原宿主与新宿主。', 'Replace the executable, create a session and compare hosts.'],
  ['11', '分离与恢复', 'Reattachment', '试试接管冲突、断线重连或原实例被同名会话替换。', 'Explore takeover, reconnection or a replacement with the same name.'],
  ['12', '有限历史与重绘', 'Screen recovery', '分离后追加输出，再恢复查看回滚范围与当前画面。', 'Append output while detached. Restore and inspect retained rows.'],
  ['13', '回滚设置', 'Scrollback settings', '选择行数后新建会话，比较宽终端和旧会话的保留上限。', 'Choose a limit, then create a new session. Compare wide rows and older hosts.'],
] as const;

export function AgentReview() {
  const l = useLabel();
  const [open, setOpen] = useState(true);
  const [scene, setScene] = useState('17');
  const [reset, setReset] = useState(0);
  const current = scenes.find(item => item[0] === scene)!;
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild>
      <Button size="sm" variant="outline" className={IS_ANDROID ? 'fixed bottom-16 right-3 z-40 h-11 bg-background shadow-md' : 'h-7 px-2'}>
        <FlaskConical aria-hidden />Agent
      </Button>
    </DialogTrigger>
    <DialogContent aria-describedby="agent-review-hint" className="agent-review flex h-[min(46rem,calc(100dvh-24px))] w-[calc(100vw-24px)] max-w-5xl flex-col gap-0 overflow-hidden p-0 text-ui"
      onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation(); }}>
      <header className="dialog-section flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b py-2 pl-4 pr-14">
        <DialogTitle className="flex items-center gap-2 text-sm">LazyTerm Agent</DialogTitle>
        <span className="font-mono text-2xs text-primary">REQ-0002 · r4-p2</span>
        <span className="text-xs text-muted-foreground">{l('内存演示 · 不连接主机', 'In memory · no network')}</span>
      </header>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2">
        <Select value={scene} onValueChange={setScene}>
          <SelectTrigger className="h-8 w-56 text-xs" aria-label={l('切换场景，重置样例', 'Change scene and reset samples')}><SelectValue /></SelectTrigger>
          <SelectContent>{scenes.map(([id, zh, en]) => <SelectItem key={id} value={id}>SC-{id} · {l(zh, en)}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="icon-sm" variant="ghost" title={l('重置场景', 'Reset scene')} aria-label={l('重置场景', 'Reset scene')} onClick={() => setReset(n => n + 1)}><RotateCcw /></Button>
        <DialogDescription id="agent-review-hint" className="min-w-44 flex-1 text-xs">{l(current[3], current[4])}</DialogDescription>
      </div>
      <div className="agent-body min-h-0 flex-1 overflow-auto" key={scene + '-' + reset}>
        {Number(scene) >= 14 ? <CommandDesk scene={scene} /> : <Hosts scene={scene} />}
      </div>
    </DialogContent>
  </Dialog>;
}

// Android previews have a separate document, app store and Back stack.
export function mountAndroidReview() {
  const node = document.createElement('div');
  document.body.appendChild(node);
  const root = createRoot(node);
  root.render(<AgentReview />);
  window.addEventListener('pagehide', () => root.unmount(), { once: true });
}
