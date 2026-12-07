import { useEffect, useState } from "react";
import type { ComponentType } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { useSettingsDialogStore, type SettingsTab } from "@/store/settings-dialog";
import { InterfaceSettings } from "./InterfaceSettings";
import { TerminalSettings } from "./TerminalSettings";
import { ConnectionSettings } from "./ConnectionSettings";
import { LayoutSettings } from "./LayoutSettings";
import { AiSettings } from "./AiSettings";
import { CredentialSettings } from "./CredentialSettings";
import { DataSettings } from "./DataSettings";
import { AboutSettings } from "./AboutSettings";
import { ArrowLeft, Bot, ChevronRight, Network, Palette, LayoutPanelLeft, KeyRound, Database, Info, Terminal } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useI18n, type TranslationKey } from "@/i18n";
import { IS_ANDROID } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useAndroidBackHandler } from "@/hooks/useAndroidBackHandler";
import { ANDROID_BACK_PRIORITY } from "@/lib/android-back";

const SETTINGS_TABS: {
  value: SettingsTab;
  icon: LucideIcon;
  labelKey: TranslationKey;
  Content: ComponentType;
  desktopOnly?: boolean;
}[] = [
  { value: "interface", icon: Palette, labelKey: "界面", Content: InterfaceSettings },
  { value: "terminal", icon: Terminal, labelKey: "终端", Content: TerminalSettings },
  { value: "connection", icon: Network, labelKey: "连接设置", Content: ConnectionSettings },
  { value: "layout", icon: LayoutPanelLeft, labelKey: "布局", Content: LayoutSettings, desktopOnly: true },
  { value: "ai", icon: Bot, labelKey: "AI 助手", Content: AiSettings, desktopOnly: true },
  { value: "credentials", icon: KeyRound, labelKey: "凭据管理", Content: CredentialSettings },
  { value: "data", icon: Database, labelKey: "数据与同步", Content: DataSettings, desktopOnly: true },
  { value: "about", icon: Info, labelKey: "关于与更新", Content: AboutSettings },
];

const ANDROID_SETTINGS_TABS = SETTINGS_TABS.filter((item) => !item.desktopOnly);

export function SettingsDialog() {
  const { t } = useI18n();
  const { open, activeTab, requestedTab, closeSettings, setActiveTab } = useSettingsDialogStore();
  const [mobilePage, setMobilePage] = useState<SettingsTab | null>(null);
  const mobileTab = ANDROID_SETTINGS_TABS.find((item) => item.value === mobilePage);
  const MobileContent = mobileTab?.Content;

  useAndroidBackHandler(IS_ANDROID && open && !!mobileTab, () => {
    setMobilePage(null);
    return true;
  }, ANDROID_BACK_PRIORITY.nestedPage);

  useEffect(() => {
    if (open && IS_ANDROID) {
      setMobilePage(requestedTab);
    }
  }, [open, requestedTab]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      closeSettings();
      window.dispatchEvent(new Event("lazy-term-focus"));
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        aria-describedby={undefined}
        closeOnOutsideClick
        onEscapeKeyDown={(event) => {
          if (IS_ANDROID && mobileTab) {
            event.preventDefault();
            setMobilePage(null);
          }
        }}
        className={cn(
          "max-w-[1000px] w-[95vw] h-[85vh] md:h-[80vh] flex flex-col gap-0 overflow-hidden p-0",
          IS_ANDROID && "h-[calc(100dvh-16px)] w-[calc(100vw-16px)]",
        )}
      >
        <DialogHeader className={cn("shrink-0 border-b border-border/60 bg-muted/15 px-6 py-5 pr-14", IS_ANDROID && "p-4 pr-12")}>
          <div className="flex min-w-0 items-center gap-2">
            {IS_ANDROID && mobileTab && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="-ml-2 h-9 w-9 shrink-0 rounded-md"
                onClick={() => setMobilePage(null)}
                aria-label={t("返回设置目录")}
              >
                <ArrowLeft className="h-5 w-5" />
              </Button>
            )}
            <DialogTitle className="truncate">
              {IS_ANDROID && mobileTab
                ? t(mobileTab.labelKey)
                : t("系统设置")}
            </DialogTitle>
          </div>
          <DialogDescription className="hidden">{t("系统设置")}</DialogDescription>
        </DialogHeader>

        {IS_ANDROID ? (
          MobileContent ? (
            <ScrollArea className="settings-scroll min-h-0 flex-1">
              <div className="settings-content p-4">
                <MobileContent />
              </div>
            </ScrollArea>
          ) : (
            <ScrollArea className="min-h-0 flex-1">
              <div className="grid gap-2 p-4">
                {ANDROID_SETTINGS_TABS.map(({ value, icon: Icon, labelKey }) => (
                  <button
                    key={value}
                    type="button"
                    className="flex min-h-16 w-full items-center gap-4 rounded-lg border border-border/45 bg-muted/20 px-4 py-3 text-left transition-colors active:bg-primary/10"
                    onClick={() => {
                      setActiveTab(value);
                      setMobilePage(value);
                    }}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">
                      {t(labelKey)}
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            </ScrollArea>
          )
        ) : (

          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as SettingsTab)} className="min-h-0 flex-1 flex overflow-hidden flex-col md:flex-row">
            <TabsList className="w-full md:w-48 flex flex-row md:flex-col h-auto md:h-full bg-muted/20 rounded-none border-b md:border-b-0 md:border-r border-border/60 p-3 gap-1 justify-start overflow-x-auto md:overflow-y-auto shrink-0">
              {SETTINGS_TABS.map(({ value, icon: Icon, labelKey }) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className="settings-nav-item w-auto shrink-0 md:w-full justify-start gap-3 px-4 py-2.5 hover:bg-accent/50 hover:text-foreground data-[state=active]:bg-primary/10 data-[state=active]:text-foreground data-[state=active]:shadow-none transition-colors duration-150"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="font-medium">{t(labelKey)}</span>
                </TabsTrigger>
              ))}
            </TabsList>

            <ScrollArea className="settings-scroll min-h-0 min-w-0 flex-1">
              <div className="settings-content p-5 md:p-7">
                {SETTINGS_TABS.map(({ value, Content }) => (
                  <TabsContent key={value} value={value} className="m-0 focus-visible:outline-none">
                    <Content />
                  </TabsContent>
                ))}
              </div>
            </ScrollArea>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
}
