import { HoverTooltip } from "@/components/ui/tooltip";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getErrorMessage } from "@/lib/errorUtils";
import { logger } from "@/lib/logger";
import { useSshProfilesStore } from "@/store/ssh-profiles";
import { useQuickCommandsStore } from "@/store/quick-commands";
import { useGitSyncStore } from "@/store/git-sync";
import { exportCredentialVault, useCredentialsStore } from "@/store/credentials";
import { parseBackup, restoreBackup, type Backup } from "@/services/configImport";
import { syncToGitDir, syncFromGitDir } from "@/services/gitConfig";
import { checkGitRepo, commitAndPushGitRepo, pullGitRepo } from "@/services/gitService";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { save, open as openDialog } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";
import { FileJson, Upload, Trash2, Send, Download, FolderOpen } from "lucide-react";
import { useI18n } from "@/i18n";
import { SettingsSection } from "./SettingsSection";

type DataSection = "backup" | "git" | "clear";
type DataFeedback = { section: DataSection; type: "success" | "error"; text: string };

export function DataSettings() {
  const { t } = useI18n();

  const [selectedImportFile, setSelectedImportFile] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<DataFeedback | null>(null);
  const { gitRepoPath, setGitRepoPath, lastSyncTime, setLastSyncTime } = useGitSyncStore();
  const [isSyncing, setIsSyncing] = useState(false);
  const [pendingRestoreData, setPendingRestoreData] = useState<Backup | null>(null);
  const [restorePassword, setRestorePassword] = useState("");
  const [restoreError, setRestoreError] = useState("");
  const [isRestoring, setIsRestoring] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  const showFeedback = (section: DataSection, text: string, type: DataFeedback["type"] = "success") => {
    setFeedback({ section, type, text });
  };

  const buildExportData = () => ({
    version: "1.0",
    exportDate: new Date().toISOString(),
    sshProfiles: useSshProfilesStore.getState().exportProfiles(),
    sshProxies: useSshProfilesStore.getState().proxies,
    quickCommands: useQuickCommandsStore.getState().commands,
    credentialVault: exportCredentialVault(),
  });

  const handleExportAll = async () => {
    try {
      const jsonString = JSON.stringify(buildExportData(), null, 2);
      // Catch invalid legacy profiles before replacing a working backup.
      parseBackup(jsonString);
      const defaultFileName = `lazy-term-backup-${new Date().toISOString().split("T")[0]}.json`;
      const filePath = await save({
        title: t("保存备份文件"), defaultPath: defaultFileName,
        filters: [{ name: t("JSON 配置文件"), extensions: ["json"] }, { name: t("所有文件"), extensions: ["*"] }],
      });
      if (!filePath) return;
      await writeTextFile(filePath, jsonString);
      showFeedback("backup", t("备份已保存至：{path}", { path: filePath }));
    } catch (error: unknown) {
      logger.error("FE/settings/data", "Failed to export backup", { error });
      showFeedback("backup", t("备份失败：{error}", { error: getErrorMessage(error) }), "error");
    }
  };

  const closeRestore = () => {
    setPendingRestoreData(null);
    setRestorePassword("");
    setRestoreError("");
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestoreData || isRestoring) return;
    setIsRestoring(true);
    setRestoreError("");
    try {
      const count = await restoreBackup(pendingRestoreData, restorePassword);
      closeRestore();
      if (!gitRepoPath) {
        showFeedback("backup", t("成功恢复 {count} 条配置数据！", { count }));
        return;
      }
      try {
        const synced = await syncToGitDir(gitRepoPath);
        showFeedback("backup", t("已恢复 {count} 条配置，并同步 {synced} 项到 Git 目录。", { count, synced }));
      } catch (error) {
        showFeedback("backup", t("已恢复 {count} 条配置，但 Git 同步失败：{error}", {
          count, error: getErrorMessage(error),
        }), "error");
      }
    } catch (error) {
      const message = error instanceof DOMException && error.name === "OperationError"
        ? t("主密码不正确或凭据数据已损坏")
        : getErrorMessage(error);
      setRestoreError(t("恢复失败：{error}", { error: message }));
    } finally {
      setIsRestoring(false);
    }
  };

  const handleImportFromFile = async () => {
    try {
      const selected = await openDialog({
        title: t("选择备份文件"), multiple: false,
        filters: [{ name: t("JSON 配置文件"), extensions: ["json"] }, { name: t("所有文件"), extensions: ["*"] }],
      });
      if (!selected || Array.isArray(selected)) return;
      setSelectedImportFile(selected);
      const rawJson = await readTextFile(selected);
      try {
        setPendingRestoreData(parseBackup(rawJson));
        setFeedback(null);
      } catch (error) {
        showFeedback("backup", t("恢复失败：{error}", { error: getErrorMessage(error) }), "error");
      }
    } catch (error: unknown) {
      showFeedback("backup", t("读取备份文件失败：{error}", { error: getErrorMessage(error) }), "error");
    }
  };


  const handleConfirmClear = async () => {
    useSshProfilesStore.setState({ proxies: [], nodes: [{ id: "root-folder", type: "folder", name: t("我的会话"), parentId: null, isExpanded: true, isRoot: true, order: 0 }] });
    useQuickCommandsStore.setState({ commands: [] });
    await useCredentialsStore.getState().clearVault();
    setSelectedImportFile(null);
    showFeedback("clear", t("会话配置、SSH 代理、快捷命令和凭据已清空。"));
    setClearConfirmOpen(false);
  };

  const handleSyncToLocal = async () => {
    if (!gitRepoPath) return;
    setIsSyncing(true);
    showFeedback("git", t("正在同步配置到本地仓库..."));
    try {
      await syncToGitDir(gitRepoPath);
      showFeedback("git", t("成功同步所有配置到本地仓库文件"));
    } catch (e) {
      showFeedback("git", t("同步出错：{error}", { error: getErrorMessage(e) }), "error");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleSelectGitRepo = async () => {
    try {
      const selected = await openDialog({ title: t("选择本地 Git 仓库文件夹"), directory: true, multiple: false });
      if (selected && typeof selected === "string") {
        const isRepo = await checkGitRepo(selected);
        if (!isRepo) {
          showFeedback("git", t("该目录不是 Git 仓库，请先初始化"), "error");
          return;
        }
        setGitRepoPath(selected);
        showFeedback("git", t("成功设置 Git 同步目录"));
      }
    } catch (e) {
      showFeedback("git", getErrorMessage(e), "error");
    }
  };

  const handleGitPush = async () => {
    if (!gitRepoPath) return;
    setIsSyncing(true);
    showFeedback("git", t("正在推送配置..."));
    try {
      await commitAndPushGitRepo(gitRepoPath, "Auto sync config " + new Date().toISOString());
      setLastSyncTime(Date.now());
      showFeedback("git", t("同步推送成功！"));
    } catch (e) {
      showFeedback("git", t("推送失败：{error}", { error: getErrorMessage(e) }), "error");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleGitPull = async () => {
    if (!gitRepoPath) return;
    setIsSyncing(true);
    showFeedback("git", t("正在拉取配置..."));
    try {
      await pullGitRepo(gitRepoPath);
    } catch (error) {
      showFeedback("git", t("拉取失败：{error}", { error: getErrorMessage(error) }), "error");
      setIsSyncing(false);
      return;
    }

    let count: number;
    try {
      count = await syncFromGitDir(gitRepoPath);
    } catch (error) {
      showFeedback("git", t("仓库已拉取，但配置导入失败：{error}", { error: getErrorMessage(error) }), "error");
      setIsSyncing(false);
      return;
    }

    try {
      setLastSyncTime(Date.now());
    } catch (error) {
      logger.warn("FE/settings/data", "Failed to persist Git sync timestamp", { error });
    }
    showFeedback("git", t("已更新 {count} 项配置，即将刷新。", { count }));
    setTimeout(() => window.location.reload(), 1500);
  };

  const selectedFileName = selectedImportFile?.split(/[\\/]/).pop() ?? null;
  const feedbackCard = feedback && (
    <div className={cn(
      "rounded-lg border px-4 py-2.5 text-sm",
      feedback.type === "success"
        ? "border-border/40 bg-muted/20 text-foreground"
        : "border-destructive/20 bg-destructive/8 text-error-foreground"
    )}>
      {feedback.text}
    </div>
  );

  return (
    <div className="flex flex-col h-full relative">
      <div className="flex flex-col gap-6">

        <SettingsSection title={t("本地备份与恢复")}>
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("备份数据")}</Label>
            <Button variant="outline" size="sm" className="h-8 px-3" onClick={handleExportAll} disabled={isSyncing || isRestoring}>
              <FileJson className="h-3.5 w-3.5 mr-1.5" />{t("导出 JSON 备份")}
            </Button>
          </div>
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("恢复数据")}</Label>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="h-8 px-3" onClick={handleImportFromFile} disabled={isSyncing || isRestoring}>
                <Upload className="h-3.5 w-3.5 mr-1.5" />{t("从 JSON 文件恢复")}
              </Button>
            </div>
          </div>
          {selectedFileName && (
            <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2">
              <div className="flex-1 min-w-0 mr-3">
                <div className="text-sm truncate">{selectedFileName}</div>
                <div className="text-3xs text-muted-foreground truncate">{selectedImportFile}</div>
              </div>
              <span className="text-3xs font-medium text-muted-foreground bg-background/80 px-1.5 py-0.5 rounded shrink-0">JSON</span>
            </div>
          )}
        </SettingsSection>
        {feedback?.section === "backup" && feedbackCard}

        <SettingsSection title={t("Git 同步")}>
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("本地仓库目录")}</Label>
            <Button variant="outline" size="sm" className="h-8 px-3" onClick={handleSelectGitRepo} disabled={isSyncing || isRestoring}>
              <FolderOpen className="h-3.5 w-3.5 mr-1.5" />{gitRepoPath ? t("更换目录") : t("选择目录")}
            </Button>
          </div>
          {gitRepoPath && (
            <div className="px-4 py-2">
              <HoverTooltip content={gitRepoPath}>
                <div className="text-sm truncate text-muted-foreground">{gitRepoPath}</div>
              </HoverTooltip>
            </div>
          )}
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("同步到本地仓库")}</Label>
            <Button variant="outline" size="sm" className="h-8 px-3" onClick={handleSyncToLocal} disabled={!gitRepoPath || isSyncing || isRestoring}>
              <FileJson className="h-3.5 w-3.5 mr-1.5" />{t("同步文件")}
            </Button>
          </div>
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("推送至远端")}</Label>
            <Button size="sm" className="h-8 px-3" onClick={handleGitPush} disabled={!gitRepoPath || isSyncing || isRestoring}>
              <Send className="h-3.5 w-3.5 mr-1.5" />{t("推送")}
            </Button>
          </div>
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("拉取到本地")}</Label>
            <Button variant="secondary" size="sm" className="h-8 px-3 border" onClick={handleGitPull} disabled={!gitRepoPath || isSyncing || isRestoring}>
              <Download className="h-3.5 w-3.5 mr-1.5" />{t("拉取")}
            </Button>
          </div>
          {lastSyncTime && (
            <div className="px-4 py-2">
              <span className="text-xs text-muted-foreground">{t("最后成功同步时间：")} {new Date(lastSyncTime).toLocaleString()}</span>
            </div>
          )}
        </SettingsSection>
        {feedback?.section === "git" && feedbackCard}

        <SettingsSection title={t("清空数据")}>
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm text-destructive">{t("清空配置和凭据")}</Label>
            <Button variant="dangerAction" size="sm" className="h-8 px-3" onClick={() => setClearConfirmOpen(true)} disabled={isSyncing || isRestoring}>
              <Trash2 className="h-3.5 w-3.5 mr-1.5" />{t("清空")}
            </Button>
          </div>
        </SettingsSection>
        {feedback?.section === "clear" && feedbackCard}
      </div>

      {/* 恢复确认弹窗 */}
      <AlertDialog open={!!pendingRestoreData} onOpenChange={(open) => { if (!open && !isRestoring) closeRestore(); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("恢复数据")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("备份中包含的会话配置、SSH 代理、快捷命令和凭据将覆盖对应的本地数据。")}
              {gitRepoPath && t("恢复后还会更新 {path} 中的配置文件。", { path: gitRepoPath })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {pendingRestoreData?.vault?.mode === "master" && (
            <div className="space-y-2">
              <Label htmlFor="backup-password">{t("备份的凭据主密码")}</Label>
              <Input id="backup-password" type="password" value={restorePassword} disabled={isRestoring}
                onChange={(event) => setRestorePassword(event.target.value)} />
            </div>
          )}
          {restoreError && <div role="alert" className="text-error-foreground text-sm">{restoreError}</div>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRestoring}>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction disabled={isRestoring} onClick={(event) => {
              event.preventDefault();
              void handleConfirmRestore();
            }}>{t("确认恢复")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 清空确认弹窗 */}
      <AlertDialog open={clearConfirmOpen} onOpenChange={(open) => { if (!open) setClearConfirmOpen(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("清空配置和凭据")}</AlertDialogTitle>
            <AlertDialogDescription>{t("将清空所有会话配置、SSH 代理、快捷命令和凭据。此操作不可恢复。")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setClearConfirmOpen(false)}>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => void handleConfirmClear()}>{t("确认清空")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
