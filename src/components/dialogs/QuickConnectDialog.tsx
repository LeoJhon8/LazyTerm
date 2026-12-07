/**
 * 快速连接弹窗 — 左侧选择连接类型，右侧展示对应配置/启动面板
 * 本地终端：卡片式展示可用 Shell，支持管理员模式一键启动
 * 远程连接：复用 connection-forms 的表单组件，提交按钮为"连接"
 */
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Terminal,
  MonitorCheck,
  ShieldAlert,
  Boxes,
} from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { ConnectionTypeList } from "./ConnectionTypeList";
import { VISIBLE_CONNECTION_TYPES } from "./connection-type-options";
import { getAvailableShells } from "@/services/shellService";
import { logger } from "@/lib/logger";
import type { NewTerminalSession } from "@/lib/session-launch";
import type { ShellInfo } from "@/types/shell";
import type { ConnectionTypeId } from "@/store/connection-type-order";
import {
  SshForm,
  RdpForm,
  VncForm,
  SerialForm,
  TelnetForm,
  LocalForm,
} from "./connection-forms";
import { IS_ANDROID } from "@/lib/platform";

/** 连接类型定义（包含本地终端） */
type QuickConnectType = ConnectionTypeId;

/** Shell 图标 */
function getShellIcon(type: string) {
  switch (type) {
    case "powershell": return <MonitorCheck className="h-4 w-4 text-blue-500" />;
    case "cmd": return <Terminal className="h-4 w-4 text-muted-foreground" />;
    case "bash": return <Terminal className="h-4 w-4 text-orange-500" />;
    case "wsl": return <Boxes className="h-4 w-4 text-purple-500" />;
    default: return <Terminal className="h-4 w-4" />;
  }
}

interface QuickConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 初始连接类型（可选） */
  initialType?: QuickConnectType;
  /** 连接回调 */
  onConnect: (sessionData: NewTerminalSession) => void;
}

export function QuickConnectDialog({ open, onOpenChange, initialType, onConnect }: QuickConnectDialogProps) {
  const { t } = useI18n();
  const [selectedType, setSelectedType] = useState<QuickConnectType>(IS_ANDROID ? "ssh" : (initialType || "local"));
  const [availableShells, setAvailableShells] = useState<ShellInfo[]>([]);
  const [adminMode, setAdminMode] = useState(false);
  const [customizeLocal, setCustomizeLocal] = useState(false);
  const localDefaults = useMemo(() => ({ admin: adminMode }), [adminMode]);

  // 加载可用 Shell 列表
  useEffect(() => {
    if (open && !IS_ANDROID) {
      getAvailableShells()
        .then(setAvailableShells)
        .catch(err => logger.error("FE/quick-connect", "获取 Shell 列表失败", { err }));
    }
  }, [open]);

  // 弹窗打开时重置
  useEffect(() => {
    if (open) {
      setSelectedType(IS_ANDROID ? "ssh" : (initialType || "local"));
      setAdminMode(false);
      setCustomizeLocal(false);
    }
  }, [open, initialType]);

  const handleLaunchShell = useCallback((shell: ShellInfo) => {
    onConnect({
      title: adminMode ? t("{name} (管理员)", { name: shell.name }) : shell.name,
      type: "local",
      config: { shell: shell.path, admin: adminMode },
    });
    onOpenChange(false);
  }, [adminMode, onConnect, onOpenChange, t]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-24px)] w-[calc(100%_-_24px)] max-w-[620px] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden rounded-xl p-0 [&>button:last-child]:top-3">
        <DialogHeader className="border-b border-border/60 py-4 pr-12 pl-4 min-[560px]:pl-5">
          <DialogTitle className="text-base leading-5">{t("快速连接")}</DialogTitle>
        </DialogHeader>

        <div className="flex min-h-0 flex-col overflow-y-auto min-[560px]:flex-row min-[560px]:overflow-hidden">
          {!IS_ANDROID && (
            <ConnectionTypeList options={VISIBLE_CONNECTION_TYPES} selectedType={selectedType} onSelect={setSelectedType} compact />
          )}

          {/* 右侧：配置面板 */}
          <div className="min-w-0 min-[560px]:min-h-0 min-[560px]:flex-1 min-[560px]:overflow-y-auto">
            <div className="px-4 py-4 min-[560px]:min-h-[360px] min-[560px]:px-5">
              {/* 本地终端面板 */}
              {selectedType === "local" && customizeLocal && (
                <div className="space-y-3">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setCustomizeLocal(false)}>
                    {t("返回 Shell 列表")}
                  </Button>
                  <LocalForm
                    initialConfig={localDefaults}
                    submitLabel="连接"
                    onSubmit={(config) => {
                      const name = config.nickname || t("本地终端");
                      onConnect({
                        title: config.admin ? t("{name} (管理员)", { name }) : name,
                        type: "local",
                        cwd: config.cwd,
                        config,
                      });
                      onOpenChange(false);
                    }}
                  />
                </div>
              )}
              {selectedType === "local" && !customizeLocal && (
                <div className="space-y-3">
                  {/* 管理员模式开关 */}
                  <div className="flex items-center gap-2.5 border-b border-border/60 pb-3">
                    <Checkbox
                      id="admin-mode"
                      checked={adminMode}
                      onCheckedChange={(checked) => setAdminMode(checked === true)}
                    />
                    <Label htmlFor="admin-mode" className="text-sm flex items-center gap-2">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                      {t("以管理员身份运行")}
                    </Label>
                  </div>

                  {/* Shell 卡片网格 */}
                  <div className="grid grid-cols-2 gap-2">
                    {availableShells.map((shell, index) => (
                      <button
                        key={`${shell.path}-${index}`}
                        onClick={() => handleLaunchShell(shell)}
                        className={cn(
                          "flex min-w-0 items-center gap-2 rounded-md border border-border/60 bg-background/65 px-3 py-2 text-left text-[13px] font-medium",
                          "transition-colors hover:border-primary/30 hover:bg-primary/5"
                        )}
                      >
                        {getShellIcon(shell.icon_type)}
                        <span className="truncate">{shell.name}</span>
                      </button>
                    ))}
                  </div>

                  {availableShells.length === 0 && (
                    <div className="text-sm text-muted-foreground text-center py-8">
                      {t("未检测到可用的终端")}
                    </div>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={() => setCustomizeLocal(true)}>
                    {t("自定义本地终端")}
                  </Button>
                </div>
              )}

              {/* 远程连接表单 */}
              {selectedType === "ssh" && <SshForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "ssh", host: cfg.host, config: { host: cfg.host, port: cfg.port, sshConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
              {selectedType === "rdp" && <RdpForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "rdp", host: cfg.host, config: { host: cfg.host, port: cfg.port, rdpConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
              {selectedType === "vnc" && <VncForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "vnc", host: cfg.host, config: { host: cfg.host, port: cfg.port, vncConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
              {selectedType === "serial" && <SerialForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.port, type: "serial", host: cfg.port, config: { serialConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
              {selectedType === "telnet" && <TelnetForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "telnet", host: cfg.host, config: { telnetConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
