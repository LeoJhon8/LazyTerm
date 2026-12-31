import { useState } from 'react';
import { ArrowRight, FolderTree, PanelsTopLeft, Plug, Settings2, Terminal } from 'lucide-react';
import { ALL_CONNECTION_TYPES } from '@/components/dialogs/connection-type-options';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/components/ui/toast';
import { useI18n } from '@/i18n';
import { emitNewConnection, emitQuickConnect } from '@/lib/quick-connect-event';
import { useSettingsDialogStore } from '@/store/settings-dialog';
import { useSettingsStore } from '@/store/settings';
import { useSlotConfigStore } from '@/store/slot-config';
import type { SessionProtocol } from '@/types/terminal';
import { useReviewText } from './text';
import { openShell, openSplit, showNotifications, showTree } from './workspace-actions';

const scenes = [
  {
    scene: 'SC-06', icon: FolderTree, title: ['欢迎页与会话树', 'Welcome & session tree'],
    hint: ['展开会话树，右键根目录新建文件夹或连接。拖动排序，再试试改名、复制和删除。',
      'Open the tree. Right-click the root to add a folder or connection. Drag to reorder, then rename, duplicate or delete.'],
    exit: ['取消拖动应保持原顺序。关闭所有标签可回到欢迎页。要从空树开始，请在模式与环境中选择 ENV-01。',
      'Cancel a drag to keep the order. Close all tabs to return to Welcome. For an empty tree choose ENV-01 in Mode & environment.'],
  },
  {
    scene: 'SC-07', icon: PanelsTopLeft, title: ['分屏与模板', 'Panes & templates'],
    hint: ['在独立标签中打开两台 SSH 主机和一个本地终端。调整分隔线，在各面板执行 hostname，核对输入目标。',
      'Open two SSH hosts and a local shell in a separate tab. Resize panes and run hostname in each to check focus.'],
    exit: ['右键标签选择「保存为工作区」或固定标签。从会话树打开模板，对比独立布局。Ctrl+Shift+F 切换专注，F11 切换沉浸。关闭示例标签后可重新创建。',
      'Right-click the tab to save as a workspace or pin it. Open the template from the tree. Try Ctrl+Shift+F and F11. Close the sample tab to recreate it.'],
  },
  {
    scene: 'SC-08', icon: Plug, title: ['六类连接表单', 'Connection forms'],
    hint: ['新建保存到根目录，右键树节点编辑，双击启动。快速连接可指定类型，不新增节点。取消或清空必填项，核对校验和回填。',
      'Create under the root, right-click to edit and double-click to start. Quick connect opens the selected type without saving. Cancel or clear required fields to check validation.'],
    exit: ['六类会话均在内存中运行。仅用示例数据，如 office.demo、demo 或 COM3。拒绝示例用 reject.demo，繁忙设备用 COM9。',
      'All six session types run in memory. Use office.demo, demo or COM3. Try reject.demo for rejection or COM9 for a busy port.'],
  },
  {
    scene: 'SC-09', icon: Terminal, title: ['终端与命令', 'Shells & commands'],
    hint: ['输入 demo-logs，滚动并搜索 WARN。通过历史和快捷命令发送到多个会话。在终端设置开启自动补全并选择数据源。',
      'Run demo-logs, scroll and search for WARN. Send history or quick commands to several sessions. Enable autocomplete and choose a source in Terminal settings.'],
    exit: ['SSH 输入 demo-notify 查看应用内通知，demo-wait 等待长命令完成，Ctrl+C 取消。本地输入 exit 观察重启。关闭标签结束会话。',
      'In SSH try demo-notify for an in-app alert or demo-wait for a long task. Ctrl+C cancels. In a local shell try exit to restart. Close the tab to end.'],
  },
  {
    scene: 'SC-10', icon: Settings2, title: ['设置与通知', 'Settings & alerts'],
    hint: ['调整主题、语言、字体与布局。开启背景图片，点击选择或更换可轮换两张内置示例，再调节透明度。',
      'Change theme, language, fonts or layout. Enable a background image and use Choose or Replace to cycle through two built-in samples. Adjust opacity.'],
    exit: ['在关于页模拟检查失败、重试或取消下载。生成示例通知后打开通知中心，查看四种状态。重置可还原设置。',
      'In About, simulate a failed check, retry or cancel the download. Open the notification center after adding four sample alerts. Reset to restore settings.'],
  },
] as const;

export type WorkspaceScene = Pick<typeof scenes[number], 'scene' | 'title'> & { sessionId?: string };

interface Props {
  active?: WorkspaceScene['scene'];
  onStart: (scene: WorkspaceScene, afterClose?: () => void) => void;
}

export function WorkspaceScenes({ active, onStart }: Props) {
  const reviewText = useReviewText();
  const { t, locale } = useI18n();
  const lang = locale === 'zh-CN' ? 0 : 1;
  const zh = lang === 0;
  const [scene, select] = useState(scenes.find(item => item.scene === active) ?? scenes[0]);
  const [protocol, setProtocol] = useState<SessionProtocol>('ssh');
  const [failed, setFailed] = useState(false);
  const hasTree = useSlotConfigStore(({ currentConfig: c }) =>
    c.left.modules.includes('SessionModule') || c.right.modules.includes('SessionModule'));
  const minutes = useSettingsStore(state => state.longCommandThresholdMinutes);
  const notifications = useSettingsStore(state => state.sshReliableNotificationEnabled);
  const settings = useSettingsDialogStore.getState().openSettings;
  const start = (afterClose?: () => void) => onStart(scene, afterClose);
  const focus = (open: () => string | undefined) => {
    try {
      const sessionId = open();
      if (sessionId) return onStart({ ...scene, sessionId });
    } catch {
      // The template launcher rolls back an incomplete workspace.
    }
    setFailed(true);
  };

  return <div className="grid grid-cols-[14rem_minmax(0,1fr)] divide-x">
    <nav className="space-y-1 p-3" aria-label={reviewText('workspaceScenes')}>
      {scenes.map(item => <Button variant="choice" key={item.scene} aria-pressed={item === scene}
        className="h-auto w-full justify-start gap-3 whitespace-normal px-3 py-2 text-left"
        onClick={() => { select(item); setFailed(false); }}>
        <item.icon aria-hidden />
        <span><span className="block font-mono text-2xs text-muted-foreground">{item.scene}</span>
          <span className="text-ui">{item.title[lang]}</span></span>
      </Button>)}
    </nav>
    <section className="prototype-detail flex min-w-0 flex-col gap-3 p-5 text-ui">
      <div className="flex items-center gap-2 font-mono text-xs text-primary">
        <scene.icon size={16} aria-hidden />{scene.scene}
      </div>
      <h3 className="text-base font-semibold">{scene.title[lang]}</h3>
      <p>{scene.hint[lang]}</p>
      <p className="text-muted-foreground">{scene.exit[lang]}</p>
      {scene.scene === 'SC-06' && !hasTree && <p role="status">
        {zh ? '请先在布局中启用会话模块。' : 'Enable Sessions in Layout first.'}
      </p>}
      {scene.scene === 'SC-08' && <div className="space-y-1">
        <p className="text-xs text-muted-foreground" id="prototype-quick-type">{zh ? '快速连接类型' : 'Quick connect type'}</p>
        <Select value={protocol} onValueChange={value => setProtocol(value as SessionProtocol)}>
          <SelectTrigger aria-labelledby="prototype-quick-type"><SelectValue /></SelectTrigger>
          <SelectContent>{ALL_CONNECTION_TYPES.map(option =>
            <SelectItem key={option.type} value={option.type}>{t(option.labelKey)}</SelectItem>)}</SelectContent>
        </Select>
      </div>}
      {scene.scene === 'SC-09' && <p className="text-xs text-muted-foreground">{notifications
        ? (zh ? 'SSH 通知阈值（分钟）' : 'SSH threshold (minutes) ') + minutes
        : (zh ? 'SSH 通知已关闭，可在连接设置开启。' : 'SSH notifications are off. Enable in Connection settings.')}</p>}
      {failed && <p role="alert" className="text-error-foreground">
        {zh ? '无法打开示例，请重试或返回场景列表。' : 'Could not open the sample. Retry or choose another scenario.'}
      </p>}
      <div className="mt-auto flex flex-wrap justify-end gap-2 pt-1">
        {scene.scene === 'SC-06' && (hasTree
          ? <Button size="sm" onClick={() => showTree() ? start() : setFailed(true)}>
            {zh ? '展开会话树' : 'Open session tree'}<ArrowRight /></Button>
          : <Button size="sm" onClick={() => start(() => settings('layout'))}>{t('布局')}</Button>)}
        {scene.scene === 'SC-07' && <Button size="sm" onClick={() => focus(openSplit)}>
          {zh ? '打开示例分屏' : 'Open split workspace'}<ArrowRight /></Button>}
        {scene.scene === 'SC-08' && <>
          <Button size="sm" variant="outline" onClick={() => start(emitNewConnection)}>{t('新建连接')}</Button>
          <Button size="sm" onClick={() => start(() => emitQuickConnect(protocol))}>{t('快速连接')}<ArrowRight /></Button>
        </>}
        {scene.scene === 'SC-09' && <>
          <Button size="sm" variant="outline" onClick={() => start(() => settings('terminal'))}>{zh ? '终端设置' : 'Terminal settings'}</Button>
          <Button size="sm" variant="outline" onClick={() => focus(() => openShell('local'))}>{t('本地终端')}</Button>
          <Button size="sm" onClick={() => focus(() => openShell('ssh'))}>SSH · web.demo<ArrowRight /></Button>
        </>}
        {scene.scene === 'SC-10' && <>
          <Button size="sm" variant="outline" onClick={() => start(() => {
            showNotifications(lang);
            toast.info(zh ? '可在通知中心查看四种示例。' : 'Four samples are in the notification center.');
          })}>{zh ? '示例通知' : 'Sample alerts'}</Button>
          <Button size="sm" variant="outline" onClick={() => start(() => settings('about'))}>{zh ? '模拟更新' : 'Simulate update'}</Button>
          <Button size="sm" onClick={() => start(() => settings('interface'))}>{t('设置')}<ArrowRight /></Button>
        </>}
      </div>
    </section>
  </div>;
}
