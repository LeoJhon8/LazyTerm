import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { HoverTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { logger } from "@/lib/logger";
import { IS_ANDROID } from "@/lib/platform";
import { DEFAULT_APP_COLOR_PALETTE, useSettingsStore, type AppBackgroundColor } from "@/store/settings";
import { APP_LANGUAGE_OPTIONS, useI18n } from "@/i18n";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { ImagePlus, X } from "lucide-react";
import { APP_BACKGROUND_OPTIONS, getAppCustomColor } from "./constants";
import { SettingsSection } from "./SettingsSection";

export function InterfaceSettings() {
  const { language, setLanguage, t } = useI18n();
  const appBackgroundColor = useSettingsStore((s) => s.appBackgroundColor);
  const moodButtonVisible = useSettingsStore((s) => s.moodButtonVisible);
  const appColorPalette = useSettingsStore((s) => s.appColorPalette ?? DEFAULT_APP_COLOR_PALETTE);
  const normalFontWeight = useSettingsStore((s) => s.normalFontWeight);
  const boldFontWeight = useSettingsStore((s) => s.boldFontWeight);
  const backgroundImageEnabled = useSettingsStore((s) => s.backgroundImageEnabled);
  const backgroundImage = useSettingsStore((s) => s.backgroundImage);
  const backgroundImagePath = useSettingsStore((s) => s.backgroundImagePath);
  const backgroundImageUiMode = useSettingsStore((s) => s.backgroundImageUiMode);
  const backgroundBlur = useSettingsStore((s) => s.backgroundBlur);
  const backgroundOpacity = useSettingsStore((s) => s.backgroundOpacity);
  const uiOpacity = useSettingsStore((s) => s.uiOpacity);
  const setSettings = useSettingsStore((s) => s.setSettings);
  const mobileHistoryVisible = useSettingsStore((s) => s.mobileHistoryVisible);
  const mobileQuickCommandsVisible = useSettingsStore((s) => s.mobileQuickCommandsVisible);

  const handleUpdateAppCustomColor = (value: string) => {
    setSettings({
      appColorPalette: { color: value },
    });
  };

  const handlePickBackgroundImage = async () => {
    try {
      const selected = await openDialog({
        title: t("选择背景图片"),
        multiple: false,
        filters: [
          { name: t("图片"), extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"] },
        ],
      });
      if (selected) {
        const path = selected as string;
        const assetUrl = convertFileSrc(path);
        logger.info("FE/settings/interface", "选择背景图片", { path, assetUrl });
        setSettings({ backgroundImage: assetUrl, backgroundImagePath: path, backgroundImageEnabled: true });
      }
    } catch (e) {
      logger.error("FE/settings/interface", "Failed to select background image", { e });
    }
  };

  return (
    <div className="flex flex-col gap-6 px-1 pb-10">
      <SettingsSection title={t("语言")}>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("界面语言")}</Label>
          <Select value={language} onValueChange={(value) => setLanguage(value as typeof language)}>
            <SelectTrigger className="h-8 w-36 bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {APP_LANGUAGE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {t(option.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </SettingsSection>

      <SettingsSection title={t("应用外观")}>
        <div className="space-y-2 px-4 py-3">
          <Label className="text-sm">{t("应用配色")}</Label>
          <div className="flex flex-wrap gap-2">
            {APP_BACKGROUND_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                className={cn(
                  "px-4 py-1.5 rounded-full text-sm transition-all duration-200",
                  appBackgroundColor === opt.value
                    ? "bg-primary text-primary-foreground shadow-sm font-medium"
                    : "bg-background/80 text-muted-foreground hover:text-foreground hover:bg-background"
                )}
                onClick={() => setSettings({ appBackgroundColor: opt.value as AppBackgroundColor })}
              >
                {t(opt.labelKey)}
              </button>
            ))}
          </div>
          {appBackgroundColor === "custom" && (
            <div className="mt-3 border-t border-border/30 pt-3">
              <div className="settings-row flex flex-wrap items-center justify-between gap-3">
                <label className="flex min-w-0 items-center gap-2 rounded-md bg-background/55 px-2 py-1.5">
                  <input
                    type="color"
                    value={getAppCustomColor(appColorPalette)}
                    onChange={(e) => handleUpdateAppCustomColor(e.target.value)}
                    className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 p-0"
                  />
                  <span className="truncate text-sm text-muted-foreground">{t("自定义颜色")}</span>
                </label>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setSettings({ appColorPalette: DEFAULT_APP_COLOR_PALETTE })}
                >
                  {t("恢复默认")}
                </Button>
              </div>
            </div>
          )}
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="mood-button-visible" className="cursor-pointer text-sm">{t("显示心情换色按钮")}</Label>
            <p id="mood-button-description" className="text-xs text-muted-foreground">
              {t("点击骰子随机切换应用和终端底色，悬停查看心情。隐藏按钮会保留配色，背景图片可能遮住底色。")}
            </p>
          </div>
          <Switch
            id="mood-button-visible"
            aria-describedby="mood-button-description"
            checked={moodButtonVisible}
            onCheckedChange={(checked) => setSettings({ moodButtonVisible: checked })}
          />
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("界面常规字重")}</Label>
          <div className="flex items-center gap-3">
            <Slider
              min={300} max={500} step={10}
              value={[normalFontWeight]}
              onValueChange={([v]) => setSettings({ normalFontWeight: Math.min(v, boldFontWeight - 10) })}
              className="w-24"
            />
            <span className="text-xs font-mono text-muted-foreground w-10 text-right">{normalFontWeight}</span>
          </div>
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("界面粗体字重")}</Label>
          <div className="flex items-center gap-3">
            <Slider
              min={450} max={700} step={10}
              value={[boldFontWeight]}
              onValueChange={([v]) => setSettings({ boldFontWeight: Math.max(v, normalFontWeight + 10) })}
              className="w-24"
            />
            <span className="text-xs font-mono text-muted-foreground w-10 text-right">{boldFontWeight}</span>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title={t("背景和透明度")}>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label htmlFor="enable-bg-img" className="text-sm cursor-pointer">{t("图片背景")}</Label>
          <Switch
            id="enable-bg-img"
            checked={backgroundImageEnabled}
            onCheckedChange={(checked) => setSettings({ backgroundImageEnabled: !!checked })}
          />
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("背景图片")}</Label>
          <div className="flex items-center gap-2">
            {backgroundImageEnabled && backgroundImage && (
              <Button variant="ghost" size="sm" className="h-7 px-2 text-muted-foreground" onClick={() => setSettings({ backgroundImage: "", backgroundImagePath: "" })}>
                <X className="h-3.5 w-3.5 mr-1" />{t("清除")}
              </Button>
            )}
            <Button variant="outline" size="sm" className="h-7 px-2" onClick={handlePickBackgroundImage} disabled={!backgroundImageEnabled}>
              <ImagePlus className="h-3.5 w-3.5 mr-1" />{backgroundImageEnabled && backgroundImage ? t("更换") : t("选择")}
            </Button>
          </div>
        </div>
        {backgroundImageEnabled && backgroundImage && (
          <div className="px-4 py-2">
            <div className="w-full h-20 rounded-lg overflow-hidden border border-border/30">
              <img
                src={backgroundImage}
                alt={t("背景图片")}
                className="w-full h-full object-cover"
                onError={(e) => {
                  logger.warn("FE/settings/appearance", "背景图片加载失败", { src: backgroundImage });
                  (e.target as HTMLImageElement).style.display = "none";
                }}
              />
            </div>
            <HoverTooltip content={backgroundImagePath}>
              <p className="text-[10px] text-muted-foreground mt-1 truncate">
                {backgroundImagePath}
              </p>
            </HoverTooltip>
          </div>
        )}
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("图片背景样式")}</Label>
          <Select
            value={backgroundImageUiMode}
            onValueChange={(value) => setSettings({ backgroundImageUiMode: value as "frosted" | "clear" })}
            disabled={!backgroundImageEnabled}
          >
            <SelectTrigger className="h-8 w-36 bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm" aria-label={t("选择图片背景模式")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="frosted">{t("毛玻璃")}</SelectItem>
              <SelectItem value="clear">{t("清晰")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("模糊度")}</Label>
          <div className="flex items-center gap-3">
            <Slider
              min={0} max={20} step={1}
              value={[backgroundBlur]}
              onValueChange={([v]) => setSettings({ backgroundBlur: v })}
              className="w-24"
              disabled={!backgroundImageEnabled}
            />
            <span className="text-xs font-mono text-muted-foreground w-10 text-right">{backgroundBlur}px</span>
          </div>
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("图片不透明度")}</Label>
          <div className="flex items-center gap-3">
            <Slider
              min={0} max={100} step={5}
              value={[backgroundOpacity]}
              onValueChange={([v]) => setSettings({ backgroundOpacity: v })}
              className="w-24"
              disabled={!backgroundImageEnabled}
            />
            <span className="text-xs font-mono text-muted-foreground w-10 text-right">{backgroundOpacity}%</span>
          </div>
        </div>
        <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <Label className="text-sm">{t("侧栏不透明度")}</Label>
          <div className="flex items-center gap-3">
            <Slider
              min={0} max={100} step={5}
              value={[uiOpacity]}
              onValueChange={([v]) => setSettings({ uiOpacity: v })}
              className="w-24"
            />
            <span className="text-xs font-mono text-muted-foreground w-10 text-right">{uiOpacity}%</span>
          </div>
        </div>
      </SettingsSection>

      {IS_ANDROID && (
        <SettingsSection title={t("底部导航")}>
          <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
            <Label htmlFor="mobile-history-visible" className="cursor-pointer text-sm">
              {t("显示历史命令入口")}
            </Label>
            <Switch
              id="mobile-history-visible"
              className="shrink-0"
              checked={mobileHistoryVisible}
              onCheckedChange={(checked) => setSettings({ mobileHistoryVisible: !!checked })}
            />
          </div>
          <div className="settings-row flex flex-wrap items-center justify-between gap-4 px-4 py-2.5">
            <Label htmlFor="mobile-quick-commands-visible" className="cursor-pointer text-sm">
              {t("显示快捷命令入口")}
            </Label>
            <Switch
              id="mobile-quick-commands-visible"
              className="shrink-0"
              checked={mobileQuickCommandsVisible}
              onCheckedChange={(checked) => setSettings({ mobileQuickCommandsVisible: !!checked })}
            />
          </div>
        </SettingsSection>
      )}
    </div>
  );
}
