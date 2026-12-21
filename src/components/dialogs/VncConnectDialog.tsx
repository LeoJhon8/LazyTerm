import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { VncFields, remotePasswordConfig, type RemotePassword } from "./connection-forms";
import { canSubmitConnectionForm } from "./connection-form-validation";
import type { VNCConfig } from "@/types/terminal";
import { useI18n } from "@/i18n";

interface VncConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (config: VNCConfig) => void;
  initialConfig?: VNCConfig;
  isDirect?: boolean;
}

export function VncConnectDialog({ open, onOpenChange, onSave, initialConfig, isDirect }: VncConnectDialogProps) {
  const { t } = useI18n();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("5900");
  const [auth, setAuth] = useState<RemotePassword>({});
  const [nickname, setNickname] = useState("");
  const [quality, setQuality] = useState(30);
  const [viewOnly, setViewOnly] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      if (initialConfig) {
        setHost(initialConfig.host || "");
        setPort(initialConfig.port?.toString() || "5900");
        setAuth(initialConfig.credentialId
          ? { credentialId: initialConfig.credentialId }
          : { password: initialConfig.password });
        setNickname(initialConfig.nickname || "");
        setQuality(initialConfig.quality ?? 30);
        setViewOnly(initialConfig.viewOnly ?? false);
        return;
      }

      setHost("");
      setPort("5900");
      setAuth({});
      setNickname("");
      setQuality(30);
      setViewOnly(false);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [open, initialConfig]);

  const parsedPort = Number(port);
  const canSubmit = canSubmitConnectionForm({ type: "vnc", host, port: parsedPort });
  const handleSave = () => {
    if (!canSubmit) return;

    onSave({
      host,
      port: parsedPort,
      ...remotePasswordConfig(auth, initialConfig?.credentialId),
      nickname: nickname || undefined,
      shared: true,
      viewOnly,
      allowJpeg: true,
      quality,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("发起临时 VNC 连接") : initialConfig ? t("编辑 VNC 配置") : t("新建 VNC 配置")}>
        <ConnectionFormLayout onSubmit={handleSave} submitLabel={initialConfig ? "保存修改" : "立即创建"} disabled={!canSubmit}>
          <VncFields
            id="vnc"
            host={host}
            port={port}
            nickname={nickname}
            onHostChange={setHost}
            onPortChange={setPort}
            onNicknameChange={setNickname}
            quality={quality}
            viewOnly={viewOnly}
            onQualityChange={setQuality}
            onViewOnlyChange={setViewOnly}
            auth={auth}
            initialAuth={isDirect ? undefined : initialConfig}
            onAuthChange={setAuth}
          />
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
