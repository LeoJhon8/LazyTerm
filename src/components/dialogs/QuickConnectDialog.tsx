/**
 * 快速连接弹窗 — 左侧选择连接类型，右侧展示对应配置/启动面板
 * 本地终端：先选中可用 Shell，再确认连接，可启用管理员模式
 * 远程连接：复用 connection-forms 的表单组件，提交按钮为"连接"
 */
import { useState, useEffect, useMemo } from "react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { ConnectionTypeList } from "./ConnectionTypeList";
import { ConnectionDialogContent, ConnectionDialogPanels, ConnectionFormLayout } from "./connection-dialog-layout";
import { LocalAdminOption } from "./LocalAdminOption";
import { ShellPicker } from "./ShellPicker";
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
  const [selectedShellPath, setSelectedShellPath] = useState<string>();
  const [adminMode, setAdminMode] = useState(false);
  const [customizeLocal, setCustomizeLocal] = useState(false);
  const selectedShell = availableShells.find((shell) => shell.path === selectedShellPath);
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
      setSelectedShellPath(undefined);
      setAdminMode(false);
      setCustomizeLocal(false);
    }
  }, [open, initialType]);

  const handleLaunchShell = () => {
    if (!selectedShell) return;
    onConnect({
      title: adminMode ? t("{name} (管理员)", { name: selectedShell.name }) : selectedShell.name,
      type: "local",
      config: { shell: selectedShell.path, admin: adminMode },
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={t("快速连接")} className="max-w-[620px] min-[560px]:min-h-[min(414px,calc(100dvh-24px))]">
        <ConnectionDialogPanels sidebar={!IS_ANDROID && (
          <ConnectionTypeList options={VISIBLE_CONNECTION_TYPES} selectedType={selectedType} onSelect={setSelectedType} compact />
        )}>
          {selectedType === "local" && customizeLocal && (
            <LocalForm
              initialConfig={localDefaults}
              submitLabel="连接"
              beforeFields={
                <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => setCustomizeLocal(false)}>
                  {t("返回 Shell 列表")}
                </Button>
              }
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
          )}
          {selectedType === "local" && !customizeLocal && (
            <ConnectionFormLayout
              onAction={handleLaunchShell}
              submitLabel="连接"
              disabled={!selectedShell}
              secondaryAction={
                <Button type="button" variant="outline" size="sm" onClick={() => setCustomizeLocal(true)}>
                  {t("自定义本地终端")}
                </Button>
              }
            >
              <ShellPicker shells={availableShells} value={selectedShellPath} onChange={setSelectedShellPath} />
              <LocalAdminOption checked={adminMode} onCheckedChange={setAdminMode} />
            </ConnectionFormLayout>
          )}

          {/* 远程连接表单 */}
          {selectedType === "ssh" && <SshForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "ssh", host: cfg.host, config: { host: cfg.host, port: cfg.port, sshConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
          {selectedType === "rdp" && <RdpForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "rdp", host: cfg.host, config: { host: cfg.host, port: cfg.port, rdpConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
          {selectedType === "vnc" && <VncForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "vnc", host: cfg.host, config: { host: cfg.host, port: cfg.port, vncConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
          {selectedType === "serial" && <SerialForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.port, type: "serial", host: cfg.port, config: { serialConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
          {selectedType === "telnet" && <TelnetForm onSubmit={(cfg) => { onConnect({ title: cfg.nickname || cfg.host, type: "telnet", host: cfg.host, config: { telnetConfig: cfg } }); onOpenChange(false); }} submitLabel="连接" />}
        </ConnectionDialogPanels>
      </ConnectionDialogContent>
    </Dialog>
  );
}
