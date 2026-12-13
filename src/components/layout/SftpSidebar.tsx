import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { downloadDir } from "@tauri-apps/api/path";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { readDir, stat } from "@tauri-apps/plugin-fs";
import {
  ArrowLeft,
  ArrowUp,
  CheckSquare,
  Download,
  File,
  Folder,
  FolderOpen,
  FolderSync,
  Loader2,
  RefreshCw,
  Square,
  Upload,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HoverTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { logger } from "@/lib/logger";
import { invokeTauri } from "@/services/tauri";
import { resolveSshCredential } from "@/store/credentials";
import { useNotificationsStore } from "@/store/notifications";
import { useSettingsStore } from "@/store/settings";
import { useSftpPanelStore } from "@/store/sftp-panel";
import { uploadSftpFiles } from "@/store/sftp-upload";
import type { SSHConfig } from "@/types/terminal";
import { useI18n } from "@/i18n";

interface RemoteEntry {
  name: string;
  is_dir: boolean;
  size: number;
  modified: number;
}

interface BrowserSessionResult {
  sessionId: string;
  homeDir: string;
  reusedSshConnection: boolean;
}

interface LocalUploadItem {
  path: string;
  name: string;
  size: number;
  relativePath: string;
  isDirectory?: boolean;
  sourcePath: string;
  sourceType: "file" | "directory";
}

interface SelectionRoot {
  path: string;
  name: string;
  type: "file" | "directory";
  size: number;
}

interface UploadProgressPayload {
  file_name: string;
  file_size: number;
  file_sent: number;
  overall_total: number;
  overall_sent: number;
}

interface DownloadProgressPayload {
  file_name: string;
  file_size: number;
  file_received: number;
  overall_total: number;
  overall_received: number;
}

interface TransferState {
  kind: "upload" | "download";
  id: string;
  fileName: string;
  transferred: number;
  total: number;
  stopping: boolean;
}

const DEFAULT_REMOTE_PATH = "~/";
const FILE_COLUMNS = "grid grid-cols-[18px_minmax(0,1fr)_48px_50px] items-center gap-1.5 px-2 @min-[300px]:grid-cols-[24px_minmax(0,1fr)_62px_72px]";

function getFileName(path: string) {
  const parts = path.split(/[/\\]/);
  return parts[parts.length - 1] || path;
}

function joinLocalPath(parent: string, child: string) {
  const separator = parent.includes("\\") ? "\\" : "/";
  return `${parent.replace(/[/\\]$/, "")}${separator}${child}`;
}

function joinRemotePath(parent: string, child: string) {
  return `${parent.endsWith("/") ? parent : `${parent}/`}${child}`;
}

function parentRemotePath(path: string, homeDir: string): string | null {
  const trimmed = path.replace(/\/+$/, "");
  const directory = trimmed === "~" || trimmed === "."
    ? homeDir.replace(/\/+$/, "")
    : trimmed;
  if (!directory) return null;

  const separator = directory.lastIndexOf("/");
  if (separator < 0) return DEFAULT_REMOTE_PATH;

  const parent = directory.slice(0, separator).replace(/\/+$/, "");
  return parent === "~" ? DEFAULT_REMOTE_PATH : parent || "/";
}

function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  const size = value / 1024 ** index;
  return `${size.toFixed(index === 0 || size >= 100 ? 0 : size >= 10 ? 1 : 2)} ${units[index]}`;
}

function resolveUploadPath(basePath: string, relativePath: string) {
  const base = basePath.trim() || "/";
  const normalized = relativePath.split(/[/\\]/).filter(Boolean).join("/");
  return `${base.endsWith("/") ? base : `${base}/`}${normalized}`;
}

function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muted">
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-300"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

export function SftpSidebar({ visible = true }: { visible?: boolean }) {
  const { locale, t } = useI18n();
  const targetNode = useSftpPanelStore((state) => state.targetNode);
  const sshSessionId = useSftpPanelStore((state) => state.sshSessionId);
  const mode = useSftpPanelStore((state) => state.mode);
  const setMode = useSftpPanelStore((state) => state.setMode);
  const setTransferActive = useSftpPanelStore((state) => state.setTransferActive);
  const autoUpdateChangedHostKeys = useSettingsStore((state) => state.autoUpdateChangedSshHostKeys);
  const addNotification = useNotificationsStore((state) => state.addNotification);
  const updateNotification = useNotificationsStore((state) => state.updateNotification);

  const [sessionInfo, setSessionInfo] = useState<BrowserSessionResult | null>(null);
  const [currentPath, setCurrentPath] = useState(DEFAULT_REMOTE_PATH);
  const [pathInput, setPathInput] = useState(DEFAULT_REMOTE_PATH);
  const [entries, setEntries] = useState<RemoteEntry[]>([]);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [loadingPath, setLoadingPath] = useState<string | null>(null);
  const loading = loadingPath !== null;
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [history, setHistory] = useState([DEFAULT_REMOTE_PATH]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [localDir, setLocalDir] = useState("");
  const [uploadItems, setUploadItems] = useState<LocalUploadItem[]>([]);
  const [uploadPreparations, setUploadPreparations] = useState(0);
  const [uploadPreparationError, setUploadPreparationError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [transfer, setTransfer] = useState<TransferState | null>(null);
  const isTransferring = transfer !== null;

  const browserSessionIdRef = useRef<string | null>(null);
  const connectionGenerationRef = useRef(0);
  const directoryRequestRef = useRef(0);
  const progressUnlistenRef = useRef<UnlistenFn | null>(null);
  const cancelledTransferIdsRef = useRef(new Set<string>());
  const dropZoneRef = useRef<HTMLElement>(null);
  const pathInputRef = useRef<HTMLInputElement>(null);

  useLayoutEffect(() => {
    const input = pathInputRef.current;
    if (!visible || !input) return;

    input.scrollLeft = input.scrollWidth;
    const observer = new ResizeObserver(() => {
      if (document.activeElement !== input) input.scrollLeft = input.scrollWidth;
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, [currentPath, visible]);

  const buildConfig = useCallback(() => {
    if (!targetNode?.config) throw new Error(t("请选择一个 SSH 连接节点"));
    const config = resolveSshCredential(targetNode.config as SSHConfig);
    return {
      host: config.host,
      port: config.port,
      username: config.username,
      password: config.password,
      private_key_path: config.privateKeyPath,
      private_key: config.privateKey,
      private_key_passphrase: config.privateKeyPassphrase,
      keep_alive: config.keepAlive,
      keep_alive_interval: config.keepAliveInterval,
      ready_timeout: config.readyTimeout,
      auto_update_changed_host_keys: autoUpdateChangedHostKeys,
    };
  }, [autoUpdateChangedHostKeys, t, targetNode]);

  const closeBrowserSession = useCallback((sessionId: string | null) => {
    if (!sessionId) return;
    void invokeTauri("sftp_close_session", { sessionId }, { scope: "FE/sftp-sidebar/close" });
  }, []);

  const openBrowserSession = useCallback(async (expectedGeneration?: number) => {
    const result = await invokeTauri<BrowserSessionResult>(
      "sftp_open_session",
      { config: buildConfig(), sshSessionId },
      { scope: "FE/sftp-sidebar/open" },
    );
    if (expectedGeneration !== undefined && expectedGeneration !== connectionGenerationRef.current) {
      closeBrowserSession(result.sessionId);
      throw new Error("SFTP session opening was superseded");
    }
    browserSessionIdRef.current = result.sessionId;
    setSessionInfo(result);
    return result.sessionId;
  }, [buildConfig, closeBrowserSession, sshSessionId]);

  const requestDirectory = useCallback(async (path: string, sessionId: string) => {
    return invokeTauri<RemoteEntry[]>(
      "sftp_list_dir",
      { config: buildConfig(), sessionId, path },
      { scope: "FE/sftp-sidebar/list" },
    );
  }, [buildConfig]);

  const loadDirectory = useCallback(async (path: string, sessionId?: string, retry = true) => {
    if (!targetNode) return false;
    const generation = connectionGenerationRef.current;
    const requestId = ++directoryRequestRef.current;
    setLoadingPath(path);
    setError(null);
    setMessage(null);

    try {
      let activeSessionId = sessionId ?? browserSessionIdRef.current;
      if (!activeSessionId) activeSessionId = await openBrowserSession(generation);
      let result: RemoteEntry[];
      try {
        result = await requestDirectory(path, activeSessionId);
      } catch (firstError) {
        if (!retry) throw firstError;
        closeBrowserSession(activeSessionId);
        if (browserSessionIdRef.current === activeSessionId) browserSessionIdRef.current = null;
        activeSessionId = await openBrowserSession(generation);
        result = await requestDirectory(path, activeSessionId);
      }

      if (requestId !== directoryRequestRef.current || generation !== connectionGenerationRef.current) return false;
      setEntries(result);
      setCurrentPath(path);
      setPathInput(path);
      setSelectedPaths([]);
      return true;
    } catch (loadError) {
      if (requestId === directoryRequestRef.current) {
        setError(t("获取目录失败: {error}", { error: String(loadError) }));
      }
      return false;
    } finally {
      if (requestId === directoryRequestRef.current) setLoadingPath(null);
    }
  }, [closeBrowserSession, openBrowserSession, requestDirectory, t, targetNode]);

  const navigateTo = useCallback(async (path: string) => {
    if (path === currentPath) {
      await loadDirectory(path);
      return;
    }
    if (await loadDirectory(path)) {
      const nextHistory = [...history.slice(0, historyIndex + 1), path];
      setHistory(nextHistory);
      setHistoryIndex(nextHistory.length - 1);
    }
  }, [currentPath, history, historyIndex, loadDirectory]);

  useEffect(() => {
    if (!targetNode) return;
    const generation = ++connectionGenerationRef.current;
    const previousSessionId = browserSessionIdRef.current;
    browserSessionIdRef.current = null;
    closeBrowserSession(previousSessionId);
    setSessionInfo(null);
    setEntries([]);
    setCurrentPath(DEFAULT_REMOTE_PATH);
    setPathInput(DEFAULT_REMOTE_PATH);
    setSelectedPaths([]);
    setUploadItems([]);
    setUploadPreparations(0);
    setUploadPreparationError(null);
    setHistory([DEFAULT_REMOTE_PATH]);
    setHistoryIndex(0);
    setError(null);
    setMessage(null);

    void downloadDir().then(setLocalDir).catch((downloadError) => {
      logger.warn("FE/sftp-sidebar", "无法获取用户下载目录", downloadError);
    });

    void (async () => {
      try {
        setLoadingPath(DEFAULT_REMOTE_PATH);
        const sessionId = await openBrowserSession(generation);
        if (generation !== connectionGenerationRef.current) {
          closeBrowserSession(sessionId);
          return;
        }
        await loadDirectory(DEFAULT_REMOTE_PATH, sessionId);
      } catch (openError) {
        if (generation === connectionGenerationRef.current) {
          setError(t("SFTP 连接失败: {error}", { error: String(openError) }));
          setLoadingPath(null);
        }
      }
    })();

    return () => {
      connectionGenerationRef.current += 1;
      directoryRequestRef.current += 1;
      const sessionId = browserSessionIdRef.current;
      browserSessionIdRef.current = null;
      closeBrowserSession(sessionId);
    };
  }, [closeBrowserSession, loadDirectory, openBrowserSession, t, targetNode?.id]);

  useEffect(() => () => {
    progressUnlistenRef.current?.();
    setTransferActive(false);
  }, [setTransferActive]);

  const collectFilesFromPath = useCallback(async (
    path: string,
    relativePath?: string,
    source?: Pick<LocalUploadItem, "sourcePath" | "sourceType">,
  ): Promise<LocalUploadItem[]> => {
    const fileInfo = await stat(path);
    const name = getFileName(path);
    const rootSource = source ?? {
      sourcePath: path,
      sourceType: fileInfo.isDirectory ? "directory" as const : "file" as const,
    };

    if (fileInfo.isFile) {
      return [{ path, name, size: Number(fileInfo.size), relativePath: relativePath ?? name, ...rootSource }];
    }
    if (!fileInfo.isDirectory) return [];

    const rootRelativePath = relativePath ?? name;
    const nested: LocalUploadItem[] = [{
      path,
      name,
      size: 0,
      relativePath: rootRelativePath,
      isDirectory: true,
      ...rootSource,
    }];
    for (const entry of await readDir(path)) {
      if (entry.isSymlink) continue;
      const childPath = joinLocalPath(path, entry.name);
      const childRelativePath = `${rootRelativePath}/${entry.name}`;
      if (entry.isDirectory) {
        nested.push(...await collectFilesFromPath(childPath, childRelativePath, rootSource));
      } else if (entry.isFile) {
        const childInfo = await stat(childPath);
        nested.push({
          path: childPath,
          name: entry.name,
          size: Number(childInfo.size),
          relativePath: childRelativePath,
          ...rootSource,
        });
      }
    }
    return nested;
  }, []);

  const addUploadPaths = useCallback(async (
    paths: string[],
    generation = connectionGenerationRef.current,
  ) => {
    if (generation !== connectionGenerationRef.current || paths.length === 0) return;
    setUploadPreparations((count) => count + 1);
    setUploadPreparationError(null);

    try {
      const collected: LocalUploadItem[] = [];
      const errors: string[] = [];
      for (const path of new Set(paths)) {
        if (generation !== connectionGenerationRef.current) return;
        try {
          const items = await collectFilesFromPath(path);
          if (items.length === 0) {
            errors.push(t("无法添加本地项目 {name}", { name: getFileName(path) }));
          }
          for (const item of items) collected.push(item);
        } catch (collectError) {
          logger.warn("FE/sftp-sidebar", "无法获取文件信息", { path, error: collectError });
          errors.push(t("无法添加本地项目 {name}：{error}", {
            name: getFileName(path),
            error: String(collectError),
          }));
        }
      }
      if (generation !== connectionGenerationRef.current) return;

      setUploadItems((current) => {
        const existing = new Set(current.map((item) => `${item.sourcePath}\0${item.path}`));
        const added = collected.filter((item) => {
          const key = `${item.sourcePath}\0${item.path}`;
          if (existing.has(key)) return false;
          existing.add(key);
          return true;
        });
        return [...current, ...added];
      });
      if (errors.length > 0) setUploadPreparationError(errors.join("\n"));
    } finally {
      if (generation === connectionGenerationRef.current) {
        setUploadPreparations((count) => count - 1);
      }
    }
  }, [collectFilesFromPath, t]);

  useEffect(() => {
    if (!targetNode || !visible || isTransferring) {
      setIsDragOver(false);
      return;
    }
    let unlisten: UnlistenFn | null = null;
    let active = true;
    void (async () => {
      try {
        const currentWindow = getCurrentWindow();
        const isWindows = /\bWindows\b/i.test(navigator.userAgent);
        const insideDropZone = (position: { x: number; y: number }) => {
          // WebView2 reports client pixels. WKWebView and WebKitGTK report logical coordinates.
          const scale = isWindows ? window.devicePixelRatio : 1;
          const hit = document.elementFromPoint(position.x / scale, position.y / scale);
          return dropZoneRef.current?.contains(hit) ?? false;
        };
        const unsubscribe = await currentWindow.onDragDropEvent((event) => {
          if (!active) return;
          if (event.payload.type === "enter" || event.payload.type === "over") {
            setIsDragOver(insideDropZone(event.payload.position));
          } else if (event.payload.type === "leave") {
            setIsDragOver(false);
          } else if (event.payload.type === "drop") {
            const shouldAdd = insideDropZone(event.payload.position);
            setIsDragOver(false);
            if (!shouldAdd) return;
            setMode("upload");
            if (event.payload.paths.length > 0) void addUploadPaths(event.payload.paths);
            else setUploadPreparationError(t("拖入内容没有可读取的本地路径"));
          }
        });
        if (active) unlisten = unsubscribe;
        else unsubscribe();
      } catch (dragError) {
        logger.warn("FE/sftp-sidebar", "无法绑定拖拽事件", dragError);
      }
    })();
    return () => {
      active = false;
      unlisten?.();
    };
  }, [addUploadPaths, isTransferring, setMode, t, targetNode, visible]);

  const selectionRoots = useMemo(() => {
    const roots = new Map<string, SelectionRoot>();
    for (const item of uploadItems) {
      const current = roots.get(item.sourcePath);
      if (current) current.size += item.size;
      else roots.set(item.sourcePath, {
        path: item.sourcePath,
        name: getFileName(item.sourcePath),
        type: item.sourceType,
        size: item.size,
      });
    }
    return [...roots.values()];
  }, [uploadItems]);

  const uploadTotal = useMemo(
    () => uploadItems.reduce((total, item) => total + item.size, 0),
    [uploadItems],
  );

  const selectUploadPaths = useCallback(async (directory: boolean) => {
    const generation = connectionGenerationRef.current;
    try {
      const selected = await openFileDialog({
        directory,
        recursive: directory,
        multiple: true,
        defaultPath: localDir || undefined,
        title: directory ? t("选择要上传的目录") : t("选择要上传的文件"),
      });
      if (!selected) return;
      await addUploadPaths(Array.isArray(selected) ? selected : [selected], generation);
    } catch (selectError) {
      if (generation === connectionGenerationRef.current) {
        setMessage(directory ? t("选择目录失败") : t("选择文件失败"));
      }
    }
  }, [addUploadPaths, localDir, t]);

  const startUpload = useCallback(async () => {
    if (!targetNode || uploadItems.length === 0 || uploadPreparations > 0 || transfer) return;
    const sessionId = browserSessionIdRef.current;
    if (!sessionId) {
      setError(t("SFTP 尚未连接"));
      return;
    }

    const uploadId = crypto.randomUUID();
    const eventName = `sftp-upload-progress-${uploadId}`;
    const items = uploadItems.map((item) => ({
      local_path: item.path,
      remote_path: resolveUploadPath(currentPath, item.relativePath),
      is_dir: item.isDirectory ?? false,
    }));
    const remotePaths = items.map((item) => item.remote_path);
    const notificationId = addNotification({
      type: "info",
      source: "sftp",
      title: t("SFTP 上传中"),
      message: targetNode.name,
      details: remotePaths.slice(0, 20),
    });

    setTransfer({ kind: "upload", id: uploadId, fileName: "", transferred: 0, total: uploadTotal, stopping: false });
    setTransferActive(true);
    setMessage(t("正在准备上传..."));
    try {
      progressUnlistenRef.current = await listen<UploadProgressPayload>(eventName, ({ payload }) => {
        setTransfer((current) => current?.id === uploadId ? {
          ...current,
          fileName: payload.file_name,
          transferred: payload.overall_sent,
          total: payload.overall_total,
        } : current);
        updateNotification(notificationId, {
          message: `${targetNode.name} · ${formatBytes(payload.overall_sent)} / ${formatBytes(payload.overall_total)}`,
          details: [`${payload.file_name} · ${formatBytes(payload.file_sent)} / ${formatBytes(payload.file_size)}`],
          read: false,
        });
      });
      const result = await uploadSftpFiles({
        config: buildConfig(),
        sessionId,
        files: items,
        progressEvent: eventName,
        uploadId,
      });
      updateNotification(notificationId, {
        type: result.uploadedPaths.length ? "success" : "info",
        title: result.title,
        message: targetNode.name,
        details: result.uploadedPaths.slice(0, 20),
        read: false,
      });
      setUploadItems([]);
      await loadDirectory(currentPath, sessionId);
      if (result.skippedCount) setMessage(result.title);
    } catch (uploadError) {
      const cancelled = cancelledTransferIdsRef.current.delete(uploadId) || uploadError === "SFTP_UPLOAD_CANCELLED";
      const text = cancelled ? t("已取消上传") : t("上传失败: {error}", { error: String(uploadError) });
      setMessage(text);
      updateNotification(notificationId, {
        type: cancelled ? "warning" : "error",
        title: cancelled ? t("已取消上传") : t("上传失败"),
        message: targetNode.name,
        details: cancelled ? [] : [String(uploadError)],
        read: false,
      });
    } finally {
      cancelledTransferIdsRef.current.delete(uploadId);
      progressUnlistenRef.current?.();
      progressUnlistenRef.current = null;
      setTransfer(null);
      setTransferActive(false);
    }
  }, [addNotification, buildConfig, currentPath, loadDirectory, setTransferActive, t, targetNode, transfer, updateNotification, uploadItems, uploadPreparations, uploadTotal]);

  const startDownload = useCallback(async () => {
    if (!targetNode || selectedPaths.length === 0 || !localDir || transfer) return;
    const sessionId = browserSessionIdRef.current;
    if (!sessionId) {
      setError(t("SFTP 尚未连接"));
      return;
    }

    const downloadId = `${targetNode.id}-${Date.now()}`;
    const eventName = `sftp-download-progress-${downloadId}`;
    const notificationId = addNotification({
      type: "info",
      source: "sftp",
      title: t("SFTP 下载中"),
      message: targetNode.name,
      details: selectedPaths,
    });

    setTransfer({ kind: "download", id: downloadId, fileName: "", transferred: 0, total: 0, stopping: false });
    setTransferActive(true);
    setMessage(t("正在准备下载..."));
    try {
      progressUnlistenRef.current = await listen<DownloadProgressPayload>(eventName, ({ payload }) => {
        setTransfer((current) => current?.id === downloadId ? {
          ...current,
          fileName: payload.file_name,
          transferred: payload.overall_received,
          total: payload.overall_total,
        } : current);
        updateNotification(notificationId, {
          message: `${targetNode.name} · ${formatBytes(payload.overall_received)} / ${formatBytes(payload.overall_total)}`,
          details: [`${payload.file_name} · ${formatBytes(payload.file_received)} / ${formatBytes(payload.file_size)}`],
          read: false,
        });
      });
      await invokeTauri("sftp_download", {
        config: buildConfig(),
        sessionId,
        remotePaths: selectedPaths,
        localDir,
        progressEvent: eventName,
        downloadId,
      }, { scope: "FE/sftp-sidebar/download" });
      setMessage(t("下载完成"));
      updateNotification(notificationId, {
        type: "success",
        title: t("下载完成"),
        message: localDir,
        details: selectedPaths,
        read: false,
      });
      setSelectedPaths([]);
    } catch (downloadError) {
      const cancelled = cancelledTransferIdsRef.current.delete(downloadId);
      const text = cancelled ? t("已取消下载") : t("下载失败: {error}", { error: String(downloadError) });
      setMessage(text);
      updateNotification(notificationId, {
        type: cancelled ? "warning" : "error",
        title: cancelled ? t("已取消下载") : t("下载失败"),
        message: targetNode.name,
        details: [String(downloadError)],
        read: false,
      });
    } finally {
      cancelledTransferIdsRef.current.delete(downloadId);
      progressUnlistenRef.current?.();
      progressUnlistenRef.current = null;
      setTransfer(null);
      setTransferActive(false);
    }
  }, [addNotification, buildConfig, localDir, selectedPaths, setTransferActive, t, targetNode, transfer, updateNotification]);

  const stopTransfer = useCallback(async () => {
    if (!transfer || transfer.stopping) return;
    cancelledTransferIdsRef.current.add(transfer.id);
    setTransfer((current) => current ? { ...current, stopping: true } : current);
    try {
      await invokeTauri(
        transfer.kind === "upload" ? "cancel_sftp_upload" : "cancel_sftp_download",
        transfer.kind === "upload" ? { uploadId: transfer.id } : { downloadId: transfer.id },
        { scope: "FE/sftp-sidebar/cancel" },
      );
    } catch (stopError) {
      cancelledTransferIdsRef.current.delete(transfer.id);
      logger.error("FE/sftp-sidebar", "取消传输失败", stopError);
      setTransfer((current) => current ? { ...current, stopping: false } : current);
    }
  }, [transfer]);

  if (!targetNode || !visible) return null;

  const parentPath = sessionInfo ? parentRemotePath(currentPath, sessionInfo.homeDir) : null;
  const openingDirectoryName = loadingPath?.replace(/\/+$/, "").split("/").pop() || loadingPath;
  const transferPercent = transfer?.total ? transfer.transferred / transfer.total * 100 : 0;

  return (
    <section ref={dropZoneRef} className="module-shell @container relative" aria-label={t("SFTP 文件管理器")}>
      <header className="module-header shrink-0">
        <div className="module-title flex items-center">
          <FolderSync className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <div className="module-title-text min-w-0">
            <div className="module-heading">SFTP · {targetNode.name}</div>
            <div className="truncate text-[11px] text-muted-foreground">
              {sessionInfo
                ? sessionInfo.reusedSshConnection ? t("已复用 SSH 连接") : t("独立 SFTP 连接")
                : t("连接中...")}
            </div>
          </div>
        </div>
      </header>

      <div className="flex shrink-0 items-center gap-1.5 border-b border-border/70 p-2">
        <HoverTooltip content={t("返回上一处目录")}>
          <span className="flex shrink-0">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={loading || historyIndex === 0}
              onClick={() => {
                const nextIndex = historyIndex - 1;
                const path = history[nextIndex];
                void loadDirectory(path).then((loaded) => {
                  if (loaded) setHistoryIndex(nextIndex);
                });
              }}
              aria-label={t("返回上一处目录")}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </span>
        </HoverTooltip>
        <HoverTooltip content={t("返回上级目录")}>
          <span className="flex shrink-0">
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={loading || parentPath === null}
              onClick={() => {
                if (parentPath !== null) void navigateTo(parentPath);
              }}
              aria-label={t("返回上级目录")}
            >
              <ArrowUp className="h-4 w-4" />
            </Button>
          </span>
        </HoverTooltip>
        <Input
          ref={pathInputRef}
          value={pathInput}
          onChange={(event) => setPathInput(event.target.value)}
          onBlur={({ currentTarget: input }) => {
            requestAnimationFrame(() => {
              if (input.isConnected && document.activeElement !== input) {
                input.scrollLeft = input.scrollWidth;
              }
            });
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && pathInput.trim()) void navigateTo(pathInput.trim());
          }}
          className="h-8 min-w-0 flex-1 font-mono text-xs"
          aria-label={t("远程路径")}
        />
        <Button variant="ghost" size="icon-sm" disabled={loading} onClick={() => void loadDirectory(currentPath)} aria-label={t("刷新")}>
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
        </Button>
      </div>

      <p role="status" className="sr-only">
        {openingDirectoryName ? t("正在打开目录 {name}…", { name: openingDirectoryName }) : ""}
      </p>
      <div className="relative min-h-0 flex-1 overflow-auto" aria-busy={loading}>
        <div className={cn(FILE_COLUMNS, "sticky top-0 z-10 border-b border-border/60 bg-card/95 py-2 text-[11px] text-muted-foreground backdrop-blur-sm")}>
          <span />
          <span>{t("名称")}</span>
          <span className="text-right">{t("大小")}</span>
          <span className="text-right">{t("修改时间")}</span>
        </div>

        {loading && entries.length === 0 ? (
          <div className="flex h-40 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : error ? (
          <div className="flex h-40 flex-col items-center justify-center gap-3 px-4 text-center text-xs text-destructive">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={() => void loadDirectory(currentPath)}>{t("重试")}</Button>
          </div>
        ) : entries.length === 0 ? (
          <div className="flex h-40 items-center justify-center text-xs text-muted-foreground">{t("没有文件或目录")}</div>
        ) : entries.map((entry) => {
          const path = joinRemotePath(currentPath, entry.name);
          const selected = selectedPaths.includes(path);
          const opening = entry.is_dir && path === loadingPath;
          return (
            <div
              key={entry.name}
              className={cn(
                FILE_COLUMNS,
                "min-h-9 border-b border-border/40 text-xs",
                opening ? "bg-primary/15" : "hover:bg-accent/45",
                selected && !opening && "bg-primary/10",
              )}
            >
              <button
                type="button"
                className="text-muted-foreground"
                disabled={mode !== "download"}
                onClick={() => setSelectedPaths((items) => selected ? items.filter((item) => item !== path) : [...items, path])}
                aria-label={selected ? t("取消选择 {name}", { name: entry.name }) : t("选择 {name}", { name: entry.name })}
              >
                {selected ? <CheckSquare className="h-4 w-4 text-primary" /> : <Square className="h-4 w-4" />}
              </button>
              <button
                type="button"
                className={cn(
                  "flex min-w-0 items-center gap-2 text-left",
                  entry.is_dir && "cursor-pointer select-none",
                )}
                onDoubleClick={() => entry.is_dir && void navigateTo(path)}
                onClick={() => {
                  if (mode === "download") {
                    setSelectedPaths((items) => selected ? items.filter((item) => item !== path) : [...items, path]);
                  }
                }}
              >
                {opening ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-primary" aria-hidden="true" />
                ) : entry.is_dir ? (
                  <Folder className="h-4 w-4 shrink-0 text-blue-500" aria-hidden="true" />
                ) : (
                  <File className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <span className="truncate">{entry.name}</span>
              </button>
              <span className="truncate text-right text-[11px] text-muted-foreground">{entry.is_dir ? "—" : formatBytes(entry.size)}</span>
              <span className="truncate text-right text-[11px] text-muted-foreground">
                {entry.modified ? new Date(entry.modified * 1000).toLocaleDateString(locale, { month: "2-digit", day: "2-digit" }) : "—"}
              </span>
            </div>
          );
        })}

      </div>

      {isDragOver && (
        <div className="pointer-events-none absolute inset-2 z-30 flex items-center justify-center rounded-md border-2 border-dashed border-primary bg-background/90 p-3 text-center text-sm font-medium text-primary backdrop-blur-sm">
          {t("松开以添加到上传列表")}
        </div>
      )}

      <div className="shrink-0 border-t border-border/70 bg-muted/15">
        <div className="grid grid-cols-2 gap-1 border-b border-border/60 p-1.5">
          <Button variant={mode === "upload" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("upload")}>
            <Upload className="mr-1.5 h-4 w-4" />{t("上传")}
          </Button>
          <Button variant={mode === "download" ? "secondary" : "ghost"} size="sm" onClick={() => setMode("download")}>
            <Download className="mr-1.5 h-4 w-4" />{t("下载")}
          </Button>
        </div>

        {transfer ? (
          <div className="space-y-2 p-3">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              {transfer.kind === "upload" ? <Upload className="h-4 w-4 shrink-0" /> : <Download className="h-4 w-4 shrink-0" />}
              <span className="min-w-0 flex-1 truncate">{transfer.fileName || (transfer.kind === "upload" ? t("正在准备上传...") : t("正在准备下载..."))}</span>
              <span className="shrink-0 text-muted-foreground">{formatBytes(transfer.transferred)} / {formatBytes(transfer.total)}</span>
              <Button variant="ghost" size="icon-xs" onClick={() => void stopTransfer()} disabled={transfer.stopping} aria-label={t("停止")}>
                {transfer.stopping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
              </Button>
            </div>
            <ProgressBar value={transferPercent} />
          </div>
        ) : mode === "upload" ? (
          <div className="space-y-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" className="flex-auto" onClick={() => void selectUploadPaths(false)}>
                <File className="mr-1.5 h-4 w-4" />{t("选择文件")}
              </Button>
              <Button variant="outline" size="sm" className="flex-auto" onClick={() => void selectUploadPaths(true)}>
                <FolderOpen className="mr-1.5 h-4 w-4" />{t("选择目录")}
              </Button>
            </div>
            {uploadPreparations > 0 ? (
              <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                {t("正在读取本地文件或目录…")}
              </div>
            ) : selectionRoots.length === 0 && (
              <p className="text-xs text-muted-foreground">{t("拖拽文件或目录到此栏以加入上传列表")}</p>
            )}
            {uploadPreparationError && (
              <p role="alert" className="max-h-20 overflow-auto whitespace-pre-line break-words text-xs text-destructive">
                {uploadPreparationError}
              </p>
            )}
            {selectionRoots.length > 0 && (
              <div className="max-h-24 space-y-1 overflow-auto rounded-md border border-border/60 bg-background/35 p-1.5">
                {selectionRoots.map((root) => (
                  <div key={root.path} className="flex min-w-0 items-center gap-2 px-1 py-0.5 text-xs">
                    {root.type === "directory" ? <Folder className="h-3.5 w-3.5 shrink-0" /> : <File className="h-3.5 w-3.5 shrink-0" />}
                    <span className="min-w-0 flex-1 truncate">{root.name}</span>
                    <span className="shrink-0 text-[11px] text-muted-foreground">{formatBytes(root.size)}</span>
                    <Button variant="ghost" size="icon-xs" onClick={() => setUploadItems((items) => items.filter((item) => item.sourcePath !== root.path))} aria-label={t("移除 {name}", { name: root.name })}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-[11px] text-muted-foreground">
                {selectionRoots.length > 0
                  ? t("共 {count} 项，总计 {size}", { count: selectionRoots.length, size: formatBytes(uploadTotal) })
                  : ""}
              </span>
              <Button size="sm" disabled={uploadItems.length === 0 || uploadPreparations > 0 || !sessionInfo} onClick={() => void startUpload()}>
                <Upload className="mr-1.5 h-4 w-4" />{t("开始上传")}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2 p-3">
            <div className="flex items-center gap-2">
              <Input value={localDir} readOnly className="h-8 min-w-0 flex-1 text-xs" aria-label={t("本地保存目录")} />
              <Button
                variant="outline"
                size="icon-sm"
                onClick={async () => {
                  const path = await openFileDialog({ directory: true, multiple: false, title: t("选择下载保存目录") });
                  if (typeof path === "string") setLocalDir(path);
                }}
                aria-label={t("选择下载保存目录")}
              >
                <FolderOpen className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-[11px] text-muted-foreground">{t("已选择 {count} 项", { count: selectedPaths.length })}</span>
              <Button size="sm" disabled={selectedPaths.length === 0 || !localDir || !sessionInfo} onClick={() => void startDownload()}>
                <Download className="mr-1.5 h-4 w-4" />{t("开始下载")}
              </Button>
            </div>
          </div>
        )}

        {message && !transfer && (
          <div className="border-t border-border/50 px-3 py-2 text-xs text-muted-foreground">{message}</div>
        )}
      </div>
    </section>
  );
}
