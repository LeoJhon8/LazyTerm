import { useMemo, useState } from "react";
import {
  ArrowLeft,
  CheckSquare,
  File,
  Folder,
  FolderSync,
  Square,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { HintedViewport } from "@/components/ui/scroll-edge-hints";
import { SftpModeSwitch } from "@/components/layout/SftpModeSwitch";
import { useI18n } from "@/i18n";
import { useSftpPanelStore } from "@/store/sftp-panel";
import type { SSHConfig } from "@/types/terminal";
import { cn } from "@/lib/utils";
import { HOME, listDirectory, normalizePath } from "./filesystem";
import { usePrototypeText } from "./text";
import { TransferQueue } from "./TransferQueue";
import { useRevision } from "./transfers";

export function SftpSidebar({ visible = true }: { visible?: boolean }) {
  const target = useSftpPanelStore(state => state.targetNode);
  const route = useSftpPanelStore(state => state.sshRouteKey);
  const liveRoute = useSftpPanelStore(state => state.liveRoute);
  if (!target) return null;
  const host = (target.config as SSHConfig).host;
  return <HostFiles key={JSON.stringify([host, route])} host={host} name={target.name}
    visible={visible} invalidRoute={route === null || (liveRoute !== undefined && liveRoute !== route)} />;
}

function HostFiles({ host, name, visible, invalidRoute }: {
  host: string; name: string; visible: boolean; invalidRoute: boolean;
}) {
  const { t } = useI18n();
  const prototypeText = usePrototypeText();
  const mode = useSftpPanelStore(state => state.mode);
  const setMode = useSftpPanelStore(state => state.setMode);
  const [path, setPath] = useState(HOME);
  const [selected, setSelected] = useState<string[]>([]);
  const revision = useRevision();
  const unavailable = invalidRoute || host === "auth-failed.demo";
  const entries = useMemo(() => unavailable ? [] : listDirectory(host, path), [host, path, revision, unavailable]);
  if (!visible) return null;

  return <section className="module-shell" aria-label={t("SFTP 文件管理器")}>
    <header className="module-header shrink-0">
      <div className="module-title flex items-center">
        <FolderSync className={cn("size-4 shrink-0", unavailable ? "text-error-foreground" : "text-primary")} aria-hidden="true" />
        <div className="module-title-text min-w-0">
          <div className="module-heading">SFTP · {name}</div>
          <div className="truncate text-2xs text-muted-foreground">{prototypeText("memoryNotice")}</div>
        </div>
      </div>
    </header>
    <div className="flex items-center gap-2 border-b border-border/70 p-2">
      <Button variant="ghost" size="icon-sm" disabled={path === "/"} onClick={() => { setPath(normalizePath("..", path)); setSelected([]); }} aria-label={prototypeText("up")}><ArrowLeft className="h-4 w-4" /></Button>
      <code className="min-w-0 flex-1 truncate rounded-md border border-border/60 bg-muted/30 px-2 py-1.5 text-xs">{path}</code>
    </div>
    <HintedViewport containerClassName="flex-1" className="flex-1">
      {unavailable ? <p className="p-4 text-sm text-error-foreground">{prototypeText(invalidRoute ? "invalidRoute" : "unavailable")}</p> : entries.length === 0 ? <p className="p-4 text-sm text-muted-foreground">{prototypeText("empty")}</p> : entries.map((entry) => {
        const checked = selected.includes(entry.path);
        return <div key={entry.path} data-selected={checked} className="selectable-row flex min-h-10 items-center gap-2 border-b border-border/40 px-3 text-sm hover:bg-list-hover">
          <button type="button" aria-label={checked ? t("取消选择 {name}", { name: entry.name }) : t("选择 {name}", { name: entry.name })} className="disabled:opacity-disabled" disabled={mode !== "download"} onClick={() => setSelected((items) => checked ? items.filter((item) => item !== entry.path) : [...items, entry.path])}>
            {checked ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4 text-muted-foreground" />}
          </button>
          {entry.is_dir ? <Folder className="h-4 w-4 text-folder" /> : <File className="h-4 w-4 text-muted-foreground" />}
          <button type="button" title={entry.name} className="selection-label min-w-0 flex-1 truncate text-left" onDoubleClick={() => {
            if (entry.is_dir) { setSelected([]); setPath(entry.path); }
          }} onKeyDown={event => {
            if (entry.is_dir && event.key === "Enter") {
              event.preventDefault();
              setSelected([]);
              setPath(entry.path);
            }
          }}>{entry.name}</button>
          <span className="text-xs text-muted-foreground">{entry.is_dir ? "—" : `${entry.size} B`}</span>
        </div>;
      })}
    </HintedViewport>
    <div className="border-t border-border/70 bg-muted/15">
      <SftpModeSwitch mode={mode} setMode={setMode} />
      <TransferQueue host={host} path={path} selected={selected} unavailable={unavailable} />
    </div>
  </section>;
}
