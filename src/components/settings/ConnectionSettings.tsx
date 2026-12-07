import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useSettingsStore } from "@/store/settings";
import {
  MAX_LONG_COMMAND_THRESHOLD_MINUTES,
  MIN_LONG_COMMAND_THRESHOLD_MINUTES,
  normalizeLongCommandThresholdMinutes,
} from "@/store/settings-values";
import { useI18n } from "@/i18n";
import { isWindowsPlatform, resolveRdpBackend, type ConfigurableRdpBackend } from "@/lib/rdp-backend";
import { IS_ANDROID, IS_SSH_BACKGROUND_MODE_SUPPORTED } from "@/lib/platform";
import { invokeTauri } from "@/services/tauri";
import { SettingsSection } from "./SettingsSection";

export function ConnectionSettings() {
  const { t } = useI18n();
  const {
    rdpBackend,
    autoUpdateChangedSshHostKeys,
    allowSavedSshPasswordReveal,
    sshTmuxDetachOtherClients,
    sshReliableNotificationEnabled,
    longCommandThresholdMinutes,
    mobileSshBackgroundServiceEnabled,
    setSettings,
  } = useSettingsStore();
  const isWindows = isWindowsPlatform();
  const resolvedRdpBackend = resolveRdpBackend(rdpBackend);

  return (
    <div className="flex flex-col gap-6 px-1 pb-10">
      <SettingsSection title={t("SSH 连接安全")}>
        <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Label htmlFor="auto-update-changed-ssh-host-keys" className="text-sm cursor-pointer">
              {t("主机密钥变更时自动更新")}
            </Label>
            <span className="text-xs text-muted-foreground">
              {t("仅对可信服务器启用。密钥变更时会替换 known_hosts 中的旧记录并继续连接。")}
            </span>
          </div>
          <Switch
            id="auto-update-changed-ssh-host-keys"
            className="shrink-0"
            checked={autoUpdateChangedSshHostKeys}
            onCheckedChange={(checked) => setSettings({ autoUpdateChangedSshHostKeys: !!checked })}
          />
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Label htmlFor="allow-saved-ssh-password-reveal" className="cursor-pointer text-sm">
              {t("允许查看已保存的 SSH 密码")}
            </Label>
            <span id="allow-saved-ssh-password-reveal-description" className="text-xs text-muted-foreground">
              {t("解锁凭据保险库后，可在编辑已保存的 SSH 连接时点击眼睛图标查看密码。")}
            </span>
          </div>
          <Switch
            id="allow-saved-ssh-password-reveal"
            aria-describedby="allow-saved-ssh-password-reveal-description"
            className="shrink-0"
            checked={allowSavedSshPasswordReveal === true}
            onCheckedChange={(checked) => setSettings({ allowSavedSshPasswordReveal: checked })}
          />
        </div>
      </SettingsSection>

      <SettingsSection title={t("命令通知")}>
        <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
          <div className="flex min-w-0 flex-col gap-0.5">
            <Label htmlFor="ssh-reliable-notification" className="text-sm cursor-pointer">
              {t("SSH 可靠通知")}
            </Label>
            <span className="text-xs text-muted-foreground">
              {t("仅在收到完成事件时通知。Bash、Zsh 和 Fish 在连接时使用临时脚本，随即清理，Shell 配置保持原样。")}
            </span>
            <span className="text-xs text-muted-foreground">
              {t("TUI 使用 OSC 9。Codex 需启用 tui.notifications，并将 tui.notification_method 设为 osc9。")}
            </span>
            <span className="text-xs text-amber-600 dark:text-amber-400">
              {t("tmux 后台模式暂不支持此通知。")}
            </span>
          </div>
          <Switch
            id="ssh-reliable-notification"
            checked={sshReliableNotificationEnabled}
            onCheckedChange={(checked) => setSettings({ sshReliableNotificationEnabled: !!checked })}
          />
        </div>
        {sshReliableNotificationEnabled && (
          <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
            <div className="flex flex-col gap-0.5">
              <Label htmlFor="long-command-threshold" className="text-sm">
                {t("长命令判定时间")}
              </Label>
              <span className="text-xs text-muted-foreground">
                {t("普通 Shell 命令达到此时长才通知；TUI 主动通知不受此限制。")}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Input
                id="long-command-threshold"
                type="number"
                min={MIN_LONG_COMMAND_THRESHOLD_MINUTES}
                max={MAX_LONG_COMMAND_THRESHOLD_MINUTES}
                step={1}
                value={longCommandThresholdMinutes}
                onChange={(event) => {
                  if (event.target.value === "") return;
                  setSettings({
                    longCommandThresholdMinutes: normalizeLongCommandThresholdMinutes(
                      event.target.valueAsNumber
                    ),
                  });
                }}
                className="h-8 w-20 rounded-md bg-background/80 px-2 text-right"
              />
              <span className="text-sm text-muted-foreground">{t("分钟")}</span>
            </div>
          </div>
        )}
      </SettingsSection>

      {IS_SSH_BACKGROUND_MODE_SUPPORTED && (
        <SettingsSection title={t("SSH 会话恢复")}>
          <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <Label htmlFor="ssh-tmux-detach-other-clients" className="cursor-pointer text-sm">
                {t("接管已附着的 tmux 会话")}
              </Label>
              <span className="text-xs text-muted-foreground">
                {t("恢复 tmux 会话时断开其他客户端，保留正在运行的命令和程序。")}
              </span>
            </div>
            <Switch
              id="ssh-tmux-detach-other-clients"
              className="shrink-0"
              checked={sshTmuxDetachOtherClients}
              onCheckedChange={(checked) => setSettings({ sshTmuxDetachOtherClients: !!checked })}
            />
          </div>
        </SettingsSection>
      )}

      {IS_ANDROID && (
        <SettingsSection title={t("Android 后台连接")}>
          <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <Label htmlFor="mobile-ssh-background-service" className="cursor-pointer text-sm">
                {t("后台保持 SSH 连接")}
              </Label>
              <span className="text-xs text-muted-foreground">
                {t("切换应用或锁屏后，通过常驻通知保持 SSH 连接并自动重连。")}
              </span>
            </div>
            <Switch
              id="mobile-ssh-background-service"
              className="shrink-0"
              checked={mobileSshBackgroundServiceEnabled}
              onCheckedChange={(checked) => setSettings({ mobileSshBackgroundServiceEnabled: !!checked })}
            />
          </div>
          <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <Label className="text-sm">{t("系统后台权限")}</Label>
              <span className="text-xs text-muted-foreground">
                {t("若后台仍会断线，可在系统设置中解除 LazyTerm 的后台运行限制。")}
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="shrink-0"
              onClick={() => {
                void invokeTauri("open_android_app_settings", undefined, {
                  scope: "FE/settings/android-background",
                }).catch(() => undefined);
              }}
            >
              {t("打开")}
            </Button>
          </div>
        </SettingsSection>
      )}

      {!IS_ANDROID && (
        <SettingsSection title={t("远程桌面")}>
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <div className="flex flex-col gap-0.5">
              <Label className="text-sm">{t("RDP 连接方案")}</Label>
              {!isWindows && <span className="text-xs text-muted-foreground">{t("非 Windows 平台使用 FreeRDP")}</span>}
            </div>
            <Select
              value={resolvedRdpBackend}
              disabled={!isWindows}
              onValueChange={(value) => setSettings({ rdpBackend: value as ConfigurableRdpBackend })}
            >
              <SelectTrigger className="h-8 w-44 bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="freerdp">FreeRDP</SelectItem>
                <SelectItem value="msrdpax">MsTscAx</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </SettingsSection>
      )}
    </div>
  );
}
