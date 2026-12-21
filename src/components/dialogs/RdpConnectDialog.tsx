import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { ConnectionDialogContent, ConnectionFormLayout } from "./connection-dialog-layout";
import { RdpFields, remotePasswordConfig, type RemotePassword } from "./connection-forms";
import { canSubmitConnectionForm } from "./connection-form-validation";
import type { RDPConfig } from "@/types/terminal";
import { useI18n } from "@/i18n";
import { resolveRdpBackend } from "@/lib/rdp-backend";
import { useSettingsStore } from "@/store/settings";

interface RdpConnectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (config: RDPConfig) => void;
  initialConfig?: RDPConfig;
  isDirect?: boolean;
}

export function RdpConnectDialog({ open, onOpenChange, onSave, initialConfig, isDirect }: RdpConnectDialogProps) {
  const { t } = useI18n();
  const configuredRdpBackend = useSettingsStore((state) => state.rdpBackend);
  const fixedBackend = resolveRdpBackend(configuredRdpBackend);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("3389");
  const [username, setUsername] = useState("");
  const [auth, setAuth] = useState<RemotePassword>({});
  const [domain, setDomain] = useState("");
  const [nickname, setNickname] = useState("");

  useEffect(() => {
    if (!open) {
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      if (initialConfig) {
        setHost(initialConfig.host || "");
        setPort(initialConfig.port?.toString() || "3389");
        setUsername(initialConfig.username || "");
        setAuth(initialConfig.credentialId
          ? { credentialId: initialConfig.credentialId }
          : { password: initialConfig.password });
        setDomain(initialConfig.domain || "");
        setNickname(initialConfig.nickname || "");
        return;
      }

      setHost("");
      setPort("3389");
      setUsername("");
      setAuth({});
      setDomain("");
      setNickname("");
    });

    return () => window.cancelAnimationFrame(frame);
  }, [open, initialConfig]);

  const parsedPort = Number(port);
  const canSubmit = canSubmitConnectionForm({ type: "rdp", host, port: parsedPort, username });
  const handleSave = () => {
    if (!canSubmit) return;

    onSave({
      host,
      port: parsedPort,
      username,
      ...remotePasswordConfig(auth, initialConfig?.credentialId),
      domain: domain || undefined,
      nickname: nickname || undefined,
      backend: fixedBackend,
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ConnectionDialogContent title={isDirect ? t("发起临时 Windows 连接") : initialConfig ? t("编辑 Windows 配置") : t("新建 Windows 配置")}>
        <ConnectionFormLayout onSubmit={handleSave} submitLabel={initialConfig ? "保存修改" : "立即创建"} disabled={!canSubmit}>
          <RdpFields
            id="rdp"
            host={host}
            port={port}
            nickname={nickname}
            onHostChange={setHost}
            onPortChange={setPort}
            onNicknameChange={setNickname}
            username={username}
            domain={domain}
            onUsernameChange={setUsername}
            onDomainChange={setDomain}
            auth={auth}
            initialAuth={isDirect ? undefined : initialConfig}
            onAuthChange={setAuth}
          />
        </ConnectionFormLayout>
      </ConnectionDialogContent>
    </Dialog>
  );
}
