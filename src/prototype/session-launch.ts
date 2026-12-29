import { getCurrentLocale } from '@/i18n';
import { toast } from '@/components/ui/toast';
import { launchWorkspaceWithSession as launch, type NewTerminalSession } from '../lib/session-launch';

export type { NewTerminalSession };

export function launchWorkspaceWithSession(session: NewTerminalSession, reuseLocal = true) {
  // Check before the launcher can replace a local pane or create a tab.
  if (session.type !== 'local' && session.type !== 'ssh') {
    const zh = getCurrentLocale() === 'zh-CN';
    const name = session.type === 'serial' ? (zh ? '串口' : 'Serial') : session.type.toUpperCase();
    toast.info(zh
      ? name + ' · 仅支持表单预览，暂不提供模拟会话。'
      : name + ' · Forms only. Simulated sessions are unavailable.');
    return;
  }
  launch(session, reuseLocal);
}
