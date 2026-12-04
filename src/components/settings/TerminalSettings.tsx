import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useSettingsStore, type TerminalRightClickBehavior } from "@/store/settings";
import { useI18n } from "@/i18n";
import { getAvailableShells } from "@/services/shellService";
import type { ShellInfo } from "@/types/shell";
import { logger } from "@/lib/logger";
import { IS_ANDROID } from "@/lib/platform";
import { SettingsSection } from "./SettingsSection";
import { TerminalDisplaySettings } from "./TerminalDisplaySettings";

export function TerminalSettings() {
  const { t } = useI18n();
  const {
    defaultShell,
    confirmCloseNonDefaultTabs,
    terminalAutocomplete,
    autocompleteSource,
    terminalTimelineEnabled,
    copyOnSelect,
    terminalRightClickBehavior,
    mobileTerminalKeysVisible,
    setSettings,
  } = useSettingsStore();
  const [shells, setShells] = useState<ShellInfo[]>([]);

  useEffect(() => {
    if (IS_ANDROID) return;
    getAvailableShells()
      .then(setShells)
      .catch((err) => logger.error("FE/settings/terminal", "获取可用 Shell 列表失败", { err }));
  }, []);

  return (
    <div className="flex flex-col gap-6 px-1 pb-10">
      <SettingsSection title={t("终端交互")}>
        {!IS_ANDROID && (
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("默认 Shell")}</Label>
            <Select value={defaultShell} onValueChange={(value) => setSettings({ defaultShell: value })}>
              <SelectTrigger className="h-8 w-36 bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm">
                <SelectValue placeholder={t("选择 Shell")} />
              </SelectTrigger>
              <SelectContent>
                {shells.map((s) => (
                  <SelectItem key={s.path} value={s.path}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label htmlFor="confirm-close" className="text-sm cursor-pointer">{t("关闭非默认终端前确认")}</Label>
          <Switch
            id="confirm-close"
            checked={confirmCloseNonDefaultTabs}
            onCheckedChange={(checked) => setSettings({ confirmCloseNonDefaultTabs: !!checked })}
          />
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="copy-on-select" className="text-sm cursor-pointer">{t("选中即复制")}</Label>
            <span className="text-xs text-muted-foreground">{t("选中文本后立即写入剪贴板")}</span>
          </div>
          <Switch
            id="copy-on-select"
            checked={copyOnSelect}
            onCheckedChange={(checked) => setSettings({ copyOnSelect: !!checked })}
          />
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("终端右键操作")}</Label>
          <Select
            value={terminalRightClickBehavior}
            onValueChange={(value) => setSettings({
              terminalRightClickBehavior: value as TerminalRightClickBehavior,
            })}
          >
            <SelectTrigger className="h-8 w-44 bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="context-menu">{t("快捷菜单")}</SelectItem>
              <SelectItem value="quick-copy-paste">{t("快捷复制/粘贴")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {IS_ANDROID && (
          <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
            <div className="flex min-w-0 flex-col gap-0.5">
              <Label htmlFor="mobile-terminal-keys-visible" className="cursor-pointer text-sm">
                {t("显示终端快捷键栏")}
              </Label>
              <span className="text-xs text-muted-foreground">
                {t("显示 Esc、Tab、Ctrl+C 和方向键，支持自定义。")}
              </span>
            </div>
            <Switch
              id="mobile-terminal-keys-visible"
              className="shrink-0"
              checked={mobileTerminalKeysVisible}
              onCheckedChange={(checked) => setSettings({ mobileTerminalKeysVisible: !!checked })}
            />
          </div>
        )}
      </SettingsSection>

      <SettingsSection title={t("命令辅助")}>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label htmlFor="terminal-autocomplete" className="text-sm cursor-pointer">{t("终端自动补全")}</Label>
          <Switch
            id="terminal-autocomplete"
            checked={terminalAutocomplete}
            onCheckedChange={(checked) => setSettings({ terminalAutocomplete: !!checked })}
          />
        </div>
        {terminalAutocomplete && (
          <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <Label className="text-sm">{t("自动补全数据源")}</Label>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autocompleteSource.includes('history')}
                  onChange={(e) => {
                    const newValue: ('history' | 'quick')[] = e.target.checked
                      ? [...autocompleteSource, 'history']
                      : autocompleteSource.filter(s => s !== 'history');
                    // 如果取消勾选后没有任何数据源，自动关闭自动补全
                    const shouldDisable = newValue.length === 0;
                    setSettings({
                      autocompleteSource: shouldDisable ? ['history', 'quick'] : newValue,
                      terminalAutocomplete: !shouldDisable
                    });
                  }}
                  className="rounded border-border/70"
                />
                <span className="text-sm">{t("历史命令")}</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autocompleteSource.includes('quick')}
                  onChange={(e) => {
                    const newValue: ('history' | 'quick')[] = e.target.checked
                      ? [...autocompleteSource, 'quick']
                      : autocompleteSource.filter(s => s !== 'quick');
                    // 如果取消勾选后没有任何数据源，自动关闭自动补全
                    const shouldDisable = newValue.length === 0;
                    setSettings({
                      autocompleteSource: shouldDisable ? ['history', 'quick'] : newValue,
                      terminalAutocomplete: !shouldDisable
                    });
                  }}
                  className="rounded border-border/70"
                />
                <span className="text-sm">{t("快捷命令")}</span>
              </label>
            </div>
          </div>
        )}
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex flex-col gap-0.5">
            <Label htmlFor="terminal-timeline" className="text-sm cursor-pointer">{t("命令时间线")}</Label>
            <span className="text-xs text-muted-foreground">{t("关闭时仍保留当前会话最近 500 条命令时间")}</span>
          </div>
          <Switch
            id="terminal-timeline"
            checked={terminalTimelineEnabled}
            onCheckedChange={(checked) => setSettings({ terminalTimelineEnabled: !!checked })}
          />
        </div>
      </SettingsSection>

      <TerminalDisplaySettings />
    </div>
  );
}
