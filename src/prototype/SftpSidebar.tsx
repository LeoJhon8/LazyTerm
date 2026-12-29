import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckSquare,
  File,
  Folder,
  FolderSync,
  Square,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { feedbackTone, type Feedback } from "@/components/ui/feedback";
import { HintedViewport } from "@/components/ui/scroll-edge-hints";
import { SftpModeSwitch } from "@/components/layout/SftpModeSwitch";
import { useI18n } from "@/i18n";
import { useNotificationsStore } from "@/store/notifications";
import { useSftpPanelStore } from "@/store/sftp-panel";
import type { SSHConfig } from "@/types/terminal";
import { cn } from "@/lib/utils";
import { filesFor, HOME, listDirectory, normalizePath } from "./filesystem";
import { usePrototypeText } from "./text";
import { review } from "./review/runtime";

const noRevision = () => 0;

export function SftpSidebar({ visible = true }: { visible?: boolean }) {
  const { t } = useI18n();
  const prototypeText = usePrototypeText();
  const targetNode = useSftpPanelStore((state) => state.targetNode);
  const mode = useSftpPanelStore((state) => state.mode);
  const setMode = useSftpPanelStore((state) => state.setMode);
  const setTransferActive = useSftpPanelStore((state) => state.setTransferActive);
  const [path, setPath] = useState(HOME);
  const [selected, setSelected] = useState<string[]>([]);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState<Feedback | null>(null);
  const [revision, refresh] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const notificationId = useRef<string | null>(null);
  const host = (targetNode?.config as SSHConfig | undefined)?.host ?? "web.demo";
  const unavailable = host === "auth-failed.demo";
  const Transfers = review.Transfers;
  const useRevision = review.useRevision ?? noRevision;
  const filesRevision = useRevision();
  const entries = useMemo(() => unavailable ? [] : listDirectory(host, path), [host, path, revision, unavailable, filesRevision]);

  const stop = (cancelled: boolean) => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
    setProgress(null);
    setTransferActive(false);
    if (cancelled) setMessage({ type: "warning", text: prototypeText("transferCancelled") });
    if (notificationId.current) {
      useNotificationsStore.getState().updateNotification(notificationId.current, {
        type: cancelled ? "warning" : "success",
        title: cancelled ? prototypeText("transferCancelled") : prototypeText("transferComplete"),
        message: host,
      });
      notificationId.current = null;
    }
  };

  useEffect(() => {
    setPath(HOME);
    setSelected([]);
    setMessage(null);
    if (!Transfers) return () => stop(true);
    // The target owns the virtual transfer. Collapsing keeps this component mounted.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host]);

  if (!targetNode || !visible) return null;

  const start = () => {
    if (timer.current !== null || unavailable || (mode === "download" && selected.length === 0)) return;
    setProgress(0);
    setMessage(null);
    setTransferActive(true);
    notificationId.current = useNotificationsStore.getState().addNotification({
      type: "info",
      source: "sftp",
      title: prototypeText("transferProgress"),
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
          content: "Uploaded inside LazyTerm Prototype.\nThis file exists only in memory.\n",
        });
      }
      stop(false);
      setMessage({ type: "success", text: prototypeText("transferComplete") });
      setSelected([]);
      refresh((current) => current + 1);
    }, 200);
  };

  return <section className="module-shell" aria-label={t("SFTP 文件管理器")}>
    <header className="module-header shrink-0">
      <div className="module-title flex items-center">
        <FolderSync className={cn("size-4 shrink-0", unavailable ? "text-error-foreground" : "text-primary")} aria-hidden="true" />
        <div className="module-title-text min-w-0">
          <div className="module-heading">SFTP · {targetNode.name}</div>
          <div className="truncate text-2xs text-muted-foreground">{prototypeText("memoryNotice")}</div>
        </div>
      </div>
    </header>
    <div className="flex items-center gap-2 border-b border-border/70 p-2">
      <Button variant="ghost" size="icon-sm" disabled={path === "/" || progress !== null} onClick={() => { setPath(normalizePath("..", path)); setSelected([]); }} aria-label={prototypeText("up")}><ArrowLeft className="h-4 w-4" /></Button>
      <code className="min-w-0 flex-1 truncate rounded-md border border-border/60 bg-muted/30 px-2 py-1.5 text-xs">{path}</code>
    </div>
    <HintedViewport containerClassName="flex-1" className="flex-1">
      {unavailable ? <p className="p-4 text-sm text-error-foreground">{prototypeText("unavailable")}</p> : entries.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{prototypeText("empty")}</p> : entries.map((entry) => {
        const checked = selected.includes(entry.path);
        return <div key={entry.path} data-selected={checked} className="selectable-row flex min-h-10 items-center gap-2 border-b border-border/40 px-3 text-sm hover:bg-list-hover">
          <button type="button" aria-label={checked ? t("取消选择 {name}", { name: entry.name }) : t("选择 {name}", { name: entry.name })} className="disabled:opacity-disabled" disabled={mode !== "download" || progress !== null} onClick={() => setSelected((items) => checked ? items.filter((item) => item !== entry.path) : [...items, entry.path])}>
            {checked ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4 text-muted-foreground" />}
          </button>
          {entry.is_dir ? <Folder className="h-4 w-4 text-folder" /> : <File className="h-4 w-4 text-muted-foreground" />}
          <button type="button" title={entry.name} className="selection-label min-w-0 flex-1 truncate text-left" onDoubleClick={() => {
            if (!entry.is_dir) return;
            if (Transfers) setSelected([]);
            setPath(entry.path);
          }}>{entry.name}</button>
          <span className="text-xs text-muted-foreground">{entry.is_dir ? "—" : `${entry.size} B`}</span>
        </div>;
      })}
    </HintedViewport>
    <div className="border-t border-border/70 bg-muted/15">
      <SftpModeSwitch mode={mode} setMode={setMode} />
      {Transfers ? <Transfers host={host} path={path} selected={selected} unavailable={unavailable} /> : <>
      <p className="px-3 pt-3 text-xs text-muted-foreground">{prototypeText("note")}</p>
      {progress !== null && <div className="mx-3 mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary" style={{ width: `${progress}%` }} /></div>}
      <div className="flex flex-wrap items-center gap-2 p-3">
        <span title={message?.text} className={cn("min-w-0 flex-1 truncate text-xs", feedbackTone[message?.type ?? "info"])}>{message?.text || (progress !== null ? `${prototypeText("transferProgress")} · ${progress}%` : mode === "download" ? t("已选择 {count} 项", { count: selected.length }) : prototypeText("startUpload"))}</span>
        {progress !== null ? <Button variant="outline" size="sm" onClick={() => stop(true)}><X className="mr-1.5 h-4 w-4" />{prototypeText("cancel")}</Button>
          : <Button size="sm" disabled={unavailable || (mode === "download" && selected.length === 0)} onClick={start}>{mode === "upload" ? prototypeText("startUpload") : prototypeText("startDownload")}</Button>}
      </div>
      </>}
    </div>
  </section>;
}
