import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckSquare,
  Download,
  File,
  Folder,
  FolderSync,
  Square,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { useNotificationsStore } from "@/store/notifications";
import { useSftpPanelStore } from "@/store/sftp-panel";
import type { SSHConfig } from "@/types/terminal";
import { cn } from "@/lib/utils";
import { filesFor, HOME, listDirectory, normalizePath } from "./filesystem";
import { useDemoText } from "./text";

export function SftpSidebar({ visible = true }: { visible?: boolean }) {
  const { t } = useI18n();
  const demoText = useDemoText();
  const targetNode = useSftpPanelStore((state) => state.targetNode);
  const mode = useSftpPanelStore((state) => state.mode);
  const setMode = useSftpPanelStore((state) => state.setMode);
  const setTransferActive = useSftpPanelStore((state) => state.setTransferActive);
  const [path, setPath] = useState(HOME);
  const [selected, setSelected] = useState<string[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [revision, refresh] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const notificationId = useRef<string | null>(null);
  const host = (targetNode?.config as SSHConfig | undefined)?.host ?? "web.demo";
  const unavailable = host === "auth-failed.demo";
  const entries = useMemo(() => unavailable ? [] : listDirectory(host, path), [host, path, revision, unavailable]);

  const stop = (cancelled: boolean) => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
    setProgress(null);
    setTransferActive(false);
    if (cancelled) setMessage(demoText("cancelled"));
    if (notificationId.current) {
      useNotificationsStore.getState().updateNotification(notificationId.current, {
        type: cancelled ? "warning" : "success",
        title: cancelled ? demoText("cancelled") : demoText("complete"),
        message: host,
      });
      notificationId.current = null;
    }
  };

  useEffect(() => {
    setPath(HOME);
    setSelected([]);
    setMessage("");
    return () => stop(true);
    // The target owns the virtual transfer. Collapsing keeps this component mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host]);

  if (!targetNode || !visible) return null;

  const start = () => {
    if (timer.current !== null || unavailable || (mode === "download" && selected.length === 0)) return;
    setProgress(0);
    setMessage("");
    setTransferActive(true);
    notificationId.current = useNotificationsStore.getState().addNotification({
      type: "info",
      source: "sftp",
      title: demoText("progress"),
      message: host,
    });
    let value = 0;
    timer.current = setInterval(() => {
      value += 10;
      setProgress(value);
      if (notificationId.current) {
        useNotificationsStore.getState().updateNotification(notificationId.current, { message: `${host} · ${value}%` });
      }
      if (value < 100) return;
      if (mode === "upload") {
        filesFor(host).set(normalizePath("sample-upload.txt", path), {
          content: "Uploaded inside LazyTerm Demo.\nThis file exists only in memory.\n",
        });
      }
      stop(false);
      setMessage(demoText("complete"));
      setSelected([]);
      refresh((current) => current + 1);
    }, 200);
  };

  return <section className="module-shell" aria-label={t("SFTP 文件管理器")}>
    <header className="module-header shrink-0">
      <div className="module-title flex items-center">
        <FolderSync className={cn("size-4 shrink-0", unavailable ? "text-destructive" : "text-primary")} aria-hidden="true" />
        <div className="module-title-text min-w-0">
          <div className="module-heading">SFTP · {targetNode.name}</div>
          <div className="truncate text-[11px] text-muted-foreground">{demoText("label")}</div>
        </div>
      </div>
    </header>
    <div className="flex items-center gap-2 border-b border-border/70 p-2">
      <Button variant="ghost" size="icon-sm" disabled={path === "/" || progress !== null} onClick={() => { setPath(normalizePath("..", path)); setSelected([]); }} aria-label={demoText("up")}><ArrowLeft className="h-4 w-4" /></Button>
      <code className="min-w-0 flex-1 truncate rounded-md border border-border/60 bg-muted/30 px-2 py-1.5 text-xs">{path}</code>
    </div>
    <div className="min-h-0 flex-1 overflow-auto">
      {unavailable ? <p className="p-4 text-sm text-destructive">{demoText("unavailable")}</p> : entries.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{demoText("empty")}</p> : entries.map((entry) => {
        const checked = selected.includes(entry.path);
        return <div key={entry.path} className="flex min-h-10 items-center gap-2 border-b border-border/40 px-3 text-sm hover:bg-accent/45">
          <button type="button" disabled={mode !== "download" || progress !== null} onClick={() => setSelected((items) => checked ? items.filter((item) => item !== entry.path) : [...items, entry.path])}>
            {mode === "download" ? checked ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4 text-muted-foreground" /> : <span className="block h-4 w-4" />}
          </button>
          {entry.is_dir ? <Folder className="h-4 w-4 text-blue-500" /> : <File className="h-4 w-4 text-muted-foreground" />}
          <button type="button" className="min-w-0 flex-1 truncate text-left" onDoubleClick={() => entry.is_dir && setPath(entry.path)}>{entry.name}</button>
          <span className="text-xs text-muted-foreground">{entry.is_dir ? "—" : `${entry.size} B`}</span>
        </div>;
      })}
    </div>
    <div className="border-t border-border/70 bg-muted/15">
      <div className="grid grid-cols-2 gap-1 border-b border-border/60 p-1.5">
        <Button variant={mode === "upload" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("upload")}><Upload className="mr-1.5 h-4 w-4" />{t("上传")}</Button>
        <Button variant={mode === "download" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("download")}><Download className="mr-1.5 h-4 w-4" />{t("下载")}</Button>
      </div>
      <p className="px-3 pt-3 text-xs text-muted-foreground">{demoText("note")}</p>
      {progress !== null && <div className="mx-3 mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${progress}%` }} /></div>}
      <div className="flex flex-wrap items-center gap-2 p-3">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{message || (progress !== null ? `${demoText("progress")} · ${progress}%` : mode === "download" ? t("已选择 {count} 项", { count: selected.length }) : demoText("startUpload"))}</span>
        {progress !== null ? <Button variant="outline" size="sm" onClick={() => stop(true)}><X className="mr-1.5 h-4 w-4" />{demoText("cancel")}</Button>
          : <Button size="sm" disabled={unavailable || (mode === "download" && selected.length === 0)} onClick={start}>{mode === "upload" ? demoText("startUpload") : demoText("startDownload")}</Button>}
      </div>
    </div>
  </section>;
}
