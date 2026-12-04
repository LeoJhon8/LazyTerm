import { useState } from "react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { DEFAULT_APP_COLOR_PALETTE, useSettingsStore } from "@/store/settings";
import {
  DEFAULT_TERMINAL_BACKGROUND_COLOR,
  TERMINAL_THEME_ECOSYSTEMS,
  getColorLuminance,
  getResolvedTerminalTheme,
  normalizeTerminalThemeName,
} from "@/config/themes";
import type { TerminalColorScheme } from "@/config/themes";
import {
  FONT_OPTIONS,
  EDITABLE_THEME_COLOR_ITEMS,
  TERMINAL_BACKGROUND_OPTIONS,
  TERMINAL_CURSOR_STYLE_OPTIONS,
  getAppCustomColor,
} from "./constants";
import { getTerminalThemeDisplayName, useI18n } from "@/i18n";
import { Plus, Trash2 } from "lucide-react";
import { SettingsSection } from "./SettingsSection";

/** 生成唯一自定义方案 ID */
function generateCustomThemeId(): string {
  return `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function TerminalDisplaySettings() {
  const { locale, t } = useI18n();
  const appBackgroundColor = useSettingsStore((s) => s.appBackgroundColor);
  const appColorPalette = useSettingsStore((s) => s.appColorPalette ?? DEFAULT_APP_COLOR_PALETTE);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const fontFamily = useSettingsStore((s) => s.fontFamily);
  const terminalNormalFontWeight = useSettingsStore((s) => s.terminalNormalFontWeight);
  const terminalBoldFontWeight = useSettingsStore((s) => s.terminalBoldFontWeight);
  const terminalColorScheme = useSettingsStore((s) => s.terminalColorScheme);
  const terminalCursorStyle = useSettingsStore((s) => s.terminalCursorStyle);
  const customThemes = useSettingsStore((s) => s.customThemes);
  const terminalBackgroundMode = useSettingsStore((s) => s.terminalBackgroundMode);
  const terminalBackgroundColor = useSettingsStore((s) => s.terminalBackgroundColor);
  const setSettings = useSettingsStore((s) => s.setSettings);

  const [editingName, setEditingName] = useState("");

  const isDarkApp = appBackgroundColor === "custom"
    ? getColorLuminance(getAppCustomColor(appColorPalette)) <= 0.42
    : appBackgroundColor === "system"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : appBackgroundColor === "dark";
  // 合并预设 + 自定义方案，按配色模式排序
  const activeCustomTheme = customThemes.find((c) => c.name === terminalColorScheme);
  const isCustomSelected = !!activeCustomTheme;
  const selectedTerminalColorScheme = activeCustomTheme
    ? terminalColorScheme
    : normalizeTerminalThemeName(terminalColorScheme);
  const ecosystemThemeOptions: TerminalColorScheme[] = TERMINAL_THEME_ECOSYSTEMS.map((theme) => ({
    ...getResolvedTerminalTheme(
      theme.name,
      customThemes,
      terminalBackgroundMode,
      terminalBackgroundColor,
      isDarkApp
    ),
    name: theme.name,
    label: theme.label,
  }));
  const customThemeOptions = customThemes.map((theme) =>
    getResolvedTerminalTheme(
      theme.name,
      customThemes,
      terminalBackgroundMode,
      terminalBackgroundColor,
      isDarkApp
    )
  );
  const allThemes: TerminalColorScheme[] = [...ecosystemThemeOptions, ...customThemeOptions];

  const handleAddCustomTheme = () => {
    const id = generateCustomThemeId();
    const newTheme: TerminalColorScheme = {
      ...getResolvedTerminalTheme(
        "system-auto",
        [],
        terminalBackgroundMode,
        terminalBackgroundColor,
        isDarkApp
      ),
      name: id,
      label: t("自定义方案"),
    };
    setSettings({
      customThemes: [...customThemes, newTheme],
      terminalColorScheme: id,
    });
    setEditingName("");
  };

  const handleDeleteCustomTheme = (themeName: string) => {
    const remaining = customThemes.filter((c) => c.name !== themeName);
    const updates: Record<string, unknown> = { customThemes: remaining };
    if (terminalColorScheme === themeName) {
      updates.terminalColorScheme = "system-auto";
    }
    setSettings(updates);
  };

  const handleUpdateCustomColor = (themeName: string, key: string, value: string) => {
    const updated = customThemes.map((c) =>
      c.name === themeName ? { ...c, [key]: value } : c
    );
    setSettings({ customThemes: updated });
  };

  const handleUpdateCustomLabel = (themeName: string, label: string) => {
    const updated = customThemes.map((c) =>
      c.name === themeName ? { ...c, label } : c
    );
    setSettings({ customThemes: updated });
  };

  const handleUpdateTerminalBackgroundColor = (value: string) => {
    setSettings({ terminalBackgroundColor: value });
  };

  const resolveColor = (color: string, fallback: string) => color === "auto" ? fallback : color;

  const renderThemePreview = (scheme: TerminalColorScheme) => {
    const bg = resolveColor(scheme.background, "var(--background)");
    const fg = resolveColor(scheme.foreground, "var(--foreground)");
    const colors = [scheme.red, scheme.green, scheme.yellow, scheme.blue, scheme.magenta, scheme.cyan];

    return (
      <div className="flex items-center gap-2">
        <div
          className="w-5 h-5 rounded border shrink-0"
          style={{ backgroundColor: bg, borderColor: resolveColor(scheme.brightBlack, "var(--border)") }}
        >
          <div className="w-full h-full flex items-center justify-center">
            <span className="text-[8px] leading-none font-semibold" style={{ color: fg }}>Aa</span>
          </div>
        </div>
        <div className="flex gap-0.5">
          {colors.map((c, i) => (
            <div
              key={i}
              className="w-2 h-2 rounded-sm shrink-0"
              style={{ backgroundColor: c === "auto" ? ["#ef4444", "#22c55e", "#eab308", "#3b82f6", "#d946ef", "#06b6d4"][i] : c }}
            />
          ))}
        </div>
      </div>
    );
  };

  // 当前终端主题的显示名（用于 tooltip）
  const currentThemeLabel = (() => {
    const theme = allThemes.find((th) => th.name === selectedTerminalColorScheme);
    return theme ? getTerminalThemeDisplayName(theme.name, theme.label, locale) : selectedTerminalColorScheme;
  })();

  return (
    <SettingsSection title={t("终端显示")}>
      <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Label className="text-sm">{t("字体")}</Label>
        <Select value={fontFamily} onValueChange={(v) => setSettings({ fontFamily: v })}>
          <SelectTrigger className="h-8 w-48 bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {FONT_OPTIONS.map((f) => (
              <SelectItem key={f.value} value={f.value} className="cursor-pointer">
                <span style={{ fontFamily: f.value }}>
                  {f.value === "monospace" ? t("系统等宽字体") : f.label}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Label className="text-sm">{t("字号")}</Label>
        <div className="flex items-center gap-3">
          <Slider
            min={10} max={24} step={1}
            value={[fontSize]}
            onValueChange={([v]) => setSettings({ fontSize: v })}
            className="w-24"
          />
          <span className="text-xs font-mono text-muted-foreground w-10 text-right">{fontSize}px</span>
        </div>
      </div>
      <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Label className="text-sm">{t("常规字重")}</Label>
        <div className="flex items-center gap-3">
          <Slider
            min={300} max={500} step={10}
            value={[terminalNormalFontWeight]}
            onValueChange={([v]) => setSettings({ terminalNormalFontWeight: Math.min(v, terminalBoldFontWeight - 10) })}
            className="w-24"
          />
          <span className="text-xs font-mono text-muted-foreground w-10 text-right">{terminalNormalFontWeight}</span>
        </div>
      </div>
      <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Label className="text-sm">{t("粗体字重")}</Label>
        <div className="flex items-center gap-3">
          <Slider
            min={500} max={900} step={10}
            value={[terminalBoldFontWeight]}
            onValueChange={([v]) => setSettings({ terminalBoldFontWeight: Math.max(v, terminalNormalFontWeight + 10) })}
            className="w-24"
          />
          <span className="text-xs font-mono text-muted-foreground w-10 text-right">{terminalBoldFontWeight}</span>
        </div>
      </div>
      <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Label className="text-sm">{t("光标样式")}</Label>
        <Select
          value={terminalCursorStyle}
          onValueChange={(value) => setSettings({ terminalCursorStyle: value as typeof terminalCursorStyle })}
        >
          <SelectTrigger className="h-8 w-36 bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm" aria-label={t("光标样式")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TERMINAL_CURSOR_STYLE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {t(option.labelKey)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2 px-4 py-2.5">
        <Label className="text-sm">{t("终端底色")}</Label>
        <div className="flex flex-wrap gap-2">
          {TERMINAL_BACKGROUND_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              className={cn(
                "px-4 py-1.5 rounded-full text-sm transition-all duration-200",
                terminalBackgroundMode === opt.value
                  ? "bg-primary text-primary-foreground shadow-sm font-medium"
                  : "bg-background/80 text-muted-foreground hover:text-foreground hover:bg-background"
              )}
              onClick={() => setSettings({ terminalBackgroundMode: opt.value })}
            >
              {t(opt.labelKey)}
            </button>
          ))}
        </div>
        {terminalBackgroundMode === "custom" && (
          <div className="mt-3 border-t border-border/30 pt-3">
            <div className="settings-row flex flex-wrap items-center justify-between gap-3">
              <label className="flex min-w-0 items-center gap-2 rounded-md bg-background/55 px-2 py-1.5">
                <input
                  type="color"
                  value={terminalBackgroundColor || DEFAULT_TERMINAL_BACKGROUND_COLOR}
                  onChange={(e) => handleUpdateTerminalBackgroundColor(e.target.value)}
                  className="h-6 w-6 shrink-0 cursor-pointer rounded border-0 p-0"
                />
                <span className="truncate text-sm text-muted-foreground">{t("自定义颜色")}</span>
              </label>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setSettings({ terminalBackgroundColor: DEFAULT_TERMINAL_BACKGROUND_COLOR })}
              >
                {t("恢复默认")}
              </Button>
            </div>
          </div>
        )}
      </div>
      <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <Label className="text-sm">{t("终端输出配色")}</Label>
        <div className="flex items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <div>
                <Select value={selectedTerminalColorScheme} onValueChange={(value) => setSettings({ terminalColorScheme: value })}>
                  <SelectTrigger className="h-8 w-auto min-w-[160px] max-w-[280px] bg-background/80 border-0 shadow-none focus:ring-1 focus:ring-primary/30 text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {allThemes.map((scheme) => {
                      const displayName = getTerminalThemeDisplayName(scheme.name, scheme.label, locale);
                      return (
                        <SelectItem key={scheme.name} value={scheme.name} className="py-2">
                          <div className="flex items-center gap-2.5">
                            {renderThemePreview(scheme)}
                            <span>{displayName}</span>
                          </div>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            </TooltipTrigger>
            <TooltipContent side="top">
              <p>{currentThemeLabel}</p>
            </TooltipContent>
          </Tooltip>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 px-2 shrink-0 text-muted-foreground hover:text-foreground"
            onClick={handleAddCustomTheme}
          >
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* 自定义方案编辑区 */}
      {isCustomSelected && activeCustomTheme && (
        <div className="px-4 py-3 space-y-3">
          <div className="settings-row flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <Label className="text-xs font-medium text-muted-foreground shrink-0">{t("方案名称")}</Label>
              <input
                type="text"
                value={editingName !== "" ? editingName : activeCustomTheme.label}
                onChange={(e) => setEditingName(e.target.value)}
                onBlur={() => {
                  if (editingName.trim()) {
                    handleUpdateCustomLabel(activeCustomTheme.name, editingName.trim());
                  }
                  setEditingName("");
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                className="h-7 px-2 text-sm bg-background/80 border rounded-md focus:ring-1 focus:ring-primary/50 outline-none flex-1 min-w-0 max-w-48"
              />
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0 ml-2"
              onClick={() => handleDeleteCustomTheme(activeCustomTheme.name)}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {EDITABLE_THEME_COLOR_ITEMS.map((item) => (
              <div key={item.key} className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={activeCustomTheme[item.key] || "#000000"}
                  onChange={(e) => handleUpdateCustomColor(activeCustomTheme.name, item.key, e.target.value)}
                  className="w-5 h-5 p-0 border-0 rounded cursor-pointer shrink-0"
                />
                <span className="text-xs text-muted-foreground truncate">{t(item.labelKey)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </SettingsSection>
  );
}
