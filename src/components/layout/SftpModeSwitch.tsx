import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import type { SftpPanelMode } from "@/store/sftp-panel";

interface SftpModeSwitchProps {
  mode: SftpPanelMode;
  setMode: (mode: SftpPanelMode) => void;
}

export function SftpModeSwitch({ mode, setMode }: SftpModeSwitchProps) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-2 gap-1 border-b border-border/60 p-1.5">
      <Button variant="choice" size="sm" aria-pressed={mode === "upload"} onClick={() => setMode("upload")}>
        <Upload className="mr-1.5 h-4 w-4" />{t("上传")}
      </Button>
      <Button variant="choice" size="sm" aria-pressed={mode === "download"} onClick={() => setMode("download")}>
        <Download className="mr-1.5 h-4 w-4" />{t("下载")}
      </Button>
    </div>
  );
}
