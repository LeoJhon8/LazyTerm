import { useState } from 'react';
import { create } from 'zustand';
import { Button } from '@/components/ui/button';
import { FeedbackText, type Feedback } from '@/components/ui/feedback';
import { Input } from '@/components/ui/input';
import { exportCredentialVault, useCredentialsStore } from '@/store/credentials';
import { usePanesStore } from '@/store/panes';
import { useQuickCommandsStore } from '@/store/quick-commands';
import { useSettingsDialogStore } from '@/store/settings-dialog';
import { useSettingsStore } from '@/store/settings';
import { useSftpPanelStore } from '@/store/sftp-panel';
import { useSshProfilesStore } from '@/store/ssh-profiles';
import { useSlotConfigStore } from '@/store/slot-config';
import { useTabsStore } from '@/store/tabs';
import { parseBackup, restoreBackup, type Backup } from '@/services/configImport';
import { syncFromGitDir, syncToGitDir } from '@/services/gitConfig';
import { Choice, Confirm, type Start, useLabel } from './controls';
import { pull, push, repository } from '../../repository';

const useData = create(() => ({
  backup: '', busy: false, page: 'vault',
  repoResult: '', appResult: '', feedback: undefined as Feedback | undefined,
}));
type Decision = 'vault' | 'all' | 'pull' | 'invalid' | 'select';
type Action = Decision | 'lock' | 'push' | 'export' | 'sync' | Backup;

async function refresh() {
  await Promise.all([useSshProfilesStore.persist.rehydrate(), useQuickCommandsStore.persist.rehydrate(),
    useSettingsStore.persist.rehydrate(), useSlotConfigStore.persist.rehydrate(), useCredentialsStore.getState().initialize()]);
  const tabs = useTabsStore.getState();
  for (const session of tabs.sessions) tabs.removeSession(session.id);
  for (const tab of tabs.tabs) {
    usePanesStore.getState().cleanupWorkspace(tab.id);
    tabs.removeTab(tab.id);
  }
  const panel = useSftpPanelStore.getState();
  if (!panel.transferActive) panel.setVisibility('inactive');
}

export function Data({ start }: {start: Start}) {
  const l = useLabel();
  const vault = useCredentialsStore();
  const count = useSshProfilesStore(s => s.nodes.filter(n => !n.isRoot).length);
  const { selected, remote } = repository;
  const { page, busy, feedback, backup, repoResult, appResult } = useData();
  const [pending, ask] = useState<Decision | Backup>();
  const [password, setPassword] = useState('');
  const set = useData.setState;
  const report = (text: string, type: Feedback['type'] = 'success') => set({ feedback: { type, text } });
  const sync = async () => {
    await syncToGitDir(repository.path);
    set({ repoResult: l('本地文件已同步，未推送','Local file synced, pending push') });
  };
  const run = async (action: Action) => {
    if (useData.getState().busy) return;
    set({ busy: true, feedback: undefined });
    ask(undefined);
    setPassword('');
    try {
      switch (action) {
        case 'lock':
          if (vault.vault?.mode === 'default') await vault.enableMasterPassword('demo');
          await vault.initialize();
          start();
          break;
        case 'vault':
        case 'all':
          await vault.clearVault();
          if (action === 'all') {
            useSshProfilesStore.setState({ proxies: [], nodes: [
              { id: 'root-folder', type: 'folder', name: l('我的会话', 'My sessions'), parentId: null, isExpanded: true, isRoot: true, order: 0 },
            ] });
            useQuickCommandsStore.setState({ commands: [] });
          }
          report(action === 'all' ? l('应用数据已清空，设置保留。','App data cleared. Settings retained.') : l('仅凭据已清空。','Only credentials cleared.'));
          break;
        case 'export': {
          const profiles = useSshProfilesStore.getState();
          const json = JSON.stringify({ version: '1.0', sshProfiles: profiles.exportProfiles(), sshProxies: profiles.proxies,
            quickCommands: useQuickCommandsStore.getState().commands, credentialVault: exportCredentialVault() });
          parseBackup(json);
          set({ backup: json });
          report(l('已导出至内存 backup.json。','Exported to backup.json in memory.'));
          break;
        }
        case 'select':
          repository.selected = true;
          set({ repoResult: l('已选库，未写文件','Selected, no files written') });
          break;
        case 'sync':
          await sync();
          break;
        case 'push':
          push();
          set({ repoResult: l('已推送现有文件','Existing file pushed') });
          break;
        case 'pull':
        case 'invalid':
          pull(action === 'invalid');
          set({ repoResult: l('已拉取，仓库已更新','Pulled, repository updated'), appResult: l('校验中','Validating') });
          try {
            await syncFromGitDir(repository.path);
          } catch {
            set({ appResult: l('导入失败，原配置与连接保留','Import failed. Config and sessions retained') });
            report(l('配置无效。可重新拉取有效版本。','Invalid configuration. Retry with a valid revision.'), 'error');
            break;
          }
          await refresh();
          set({ appResult: l('已导入并断开会话','Imported and disconnected') });
          if (useCredentialsStore.getState().status === 'locked') start();
          break;
        default:
          await restoreBackup(action, password);
          if (repository.selected) {
            try { await sync(); }
            catch { return report(l('已恢复，但本地同步失败。','Restored, but local sync failed.'), 'warning'); }
          }
          report(l('已恢复备份。','Backup restored.'));
      }
    } catch {
      report(l('操作失败。请检查示例配置和主密码后重试。','Operation failed. Check sample data and master password, then retry.'), 'error');
    } finally {
      set({ busy: false });
    }
  };
  const prepare = (json: string) => {
    set({ feedback: undefined });
    try { ask(parseBackup(json)); }
    catch { report(l('备份格式无效，未写入。','Invalid backup. No data written.'), 'error'); }
  };
  const messages: Record<Decision, string> = {
    vault: l('清空凭据和主密码？保留会话，原引用可能失效。','Clear credentials and master password? Sessions stay, references may break.'),
    all: l('清空会话树、代理列表、快捷命令和保险库？保留设置与虚拟备份。','Clear sessions, proxies, commands and vault? Settings and virtual backups stay.'),
    select: l('选择虚拟仓库 memory://ops？只保存路径。','Select memory://ops? Saves only the path.'),
    pull: l('拉取后覆盖配置并断开当前会话。继续吗？','Pull, replace configuration and disconnect current sessions?'),
    invalid: l('拉取含非法配置的样例版本？将替换仓库内的文件。','Pull an invalid sample revision and replace the repository file?'),
  };
  if (pending) return <>
    {typeof pending === 'object' && pending.vault?.mode === 'master' &&
      <Input type="password" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)}
        aria-label={l('备份主密码','Backup password')} placeholder={l('备份主密码','Backup password')} />}
    <Confirm message={typeof pending === 'string' ? messages[pending] :
      l('用 backup.json 覆盖会话、代理、快捷命令和保险库？','Replace sessions, proxies, commands and vault with backup.json?')}
      danger={pending !== 'select'} confirm={() => void run(pending)} cancel={() => { ask(undefined); setPassword(''); }} />
  </>;
  return <>
    <p className="text-xs text-muted-foreground">{l('仅内存 · 会话树','Memory only · Tree')} {count} · {l('凭据','Credentials')} {vault.credentials.length}
      {' · '}{l('重置原型会丢弃全部临时数据并恢复环境。','Reset discards all changes and restores this environment.')}</p>
    <fieldset disabled={busy} className="min-w-0 space-y-3">
      <Choice label={l('操作','Section')} value={page} change={page => set({ page, feedback: undefined })}
        options={[[ 'vault',l('凭据和清空','Vault & clearing') ],['backup',l('备份与恢复','Backup & restore')],['git','Git']]} />
      {page === 'vault' && <>
        <p>{vault.vault?.mode === 'master' ? l('使用已设置的示例主密码。','Use your existing sample master password.') :
          l('首次锁定将使用示例主密码 demo。可先尝试错误密码。','First lock sets the sample master password to demo. Try a wrong password first.')}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => start(() => useSettingsDialogStore.getState().openSettings('credentials'))}>{l('管理凭据','Manage credentials')}</Button>
          <Button size="sm" variant="outline" onClick={() => void run('lock')}>{l('锁定保险库','Lock vault')}</Button>
        </div>
        <div className="flex flex-wrap gap-2 border-t pt-2">
          <Button size="sm" variant="dangerAction" onClick={() => ask('vault')}>{l('清空凭据','Clear credentials')}…</Button>
          <Button size="sm" variant="dangerAction" onClick={() => ask('all')}>{l('清空应用数据','Clear app data')}…</Button>
        </div>
      </>}
      {page === 'backup' && <>
        <p>{l('虚拟备份包含会话、代理、快捷命令和保险库。重新导出会替换内存备份。','Back up sessions, proxies, commands and vault. Export replaces the in-memory backup.')}</p>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => void run('export')}>{l('导出','Export')}</Button>
          <Button size="sm" variant="outline" disabled={!backup} onClick={() => prepare(backup)}>{l('导入','Import')} backup.json</Button>
          <Button size="sm" variant="outline" onClick={() => prepare('{"version":"0"}')}>{l('导入无效样例','Import invalid sample')}</Button>
        </div>
      </>}
      {page === 'git' && <>
        <p className="text-xs">{l('依次选库、同步文件、推送后即可拉取。推送使用现有文件。导入成功会关闭模拟连接。','Select, sync, then push to enable pull. Push uses the existing file. Successful import closes simulated connections.')}</p>
        <code className="block truncate text-xs">{selected ? repository.path + '/lazy-term-config.json' : l('未选库','No repository')}</code>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => ask('select')}>{l('选库','Select')}</Button>
          <Button size="sm" disabled={!selected} onClick={() => void run('sync')}>{l('同步文件','Sync file')}</Button>
          <Button size="sm" variant="outline" disabled={!repository.local} onClick={() => void run('push')}>{l('推送','Push')}</Button>
          <Button size="sm" variant="outline" disabled={!remote} onClick={() => ask('pull')}>{l('拉取','Pull')}</Button>
          <Button size="sm" variant="outline" disabled={!selected} onClick={() => ask('invalid')}>{l('拉取无效样例','Pull invalid sample')}</Button>
        </div>
        <div role="status" className="grid grid-cols-[auto_1fr] gap-2 rounded-md bg-muted/40 p-3 text-xs">
          <strong>{l('仓库','Repository')}</strong><span>{repoResult || '—'}</span>
          <strong>{l('应用','App')}</strong><span>{appResult || '—'}</span>
        </div>
      </>}
    </fieldset>
    {busy && <p role="status">{l('处理中…','Working…')}</p>}
    {feedback && <FeedbackText result={feedback} />}
  </>;
}
