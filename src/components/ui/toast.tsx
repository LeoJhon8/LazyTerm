import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { CheckCircle, XCircle, Info, X, File } from "lucide-react";
import { useI18n } from "@/i18n";

type ToastType = "success" | "error" | "info";

interface ToastMessage {
  id: number;
  text: string;
  type: ToastType;
  files?: string[];
  autoDismissMs: number | null;
}

const MAX_VISIBLE_TOASTS = 5;

// 全局 toast 状态管理
let toastIdCounter = 0;
const toastListeners = new Set<() => void>();
let globalToasts: ToastMessage[] = [];

function notifyListeners() {
  toastListeners.forEach((listener) => listener());
}

function addToast(text: string, type: ToastType = "info", files?: string[]) {
  const id = ++toastIdCounter;
  const autoDismissMs = type === "error"
    ? null
    : files && files.length > 0
      ? 6000
      : 4500;
  globalToasts = [...globalToasts, { id, text, type, files, autoDismissMs }];
  notifyListeners();
}

function removeToast(id: number) {
  globalToasts = globalToasts.filter((t) => t.id !== id);
  notifyListeners();
}

function subscribeToToasts(listener: () => void) {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

function getToastSnapshot() {
  return globalToasts;
}

// 导出全局方法
export const toast = {
  success: (text: string, files?: string[]) => addToast(text, "success", files),
  error: (text: string) => addToast(text, "error"),
  info: (text: string) => addToast(text, "info"),
};

// Toast 图标映射
const toastConfig = {
  success: {
    icon: CheckCircle,
    className: "text-emerald-700 dark:text-emerald-400",
  },
  error: {
    icon: XCircle,
    className: "text-destructive",
  },
  info: {
    icon: Info,
    className: "text-primary",
  },
};

function ToastItem({
  item,
  onClose,
  closeLabel,
}: {
  item: ToastMessage;
  onClose: (id: number) => void;
  closeLabel: string;
}) {
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef<number | null>(item.autoDismissMs);
  const startedAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (remainingRef.current === null || paused) {
      return;
    }

    const delay = Math.max(0, remainingRef.current);
    startedAtRef.current = Date.now();
    const timer = window.setTimeout(() => {
      remainingRef.current = 0;
      onClose(item.id);
    }, delay);

    return () => {
      window.clearTimeout(timer);
      if (startedAtRef.current !== null && remainingRef.current !== null) {
        const elapsed = Date.now() - startedAtRef.current;
        remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      }
      startedAtRef.current = null;
    };
  }, [item.id, onClose, paused]);

  const config = toastConfig[item.type];
  const Icon = config.icon;

  return (
    <div
      role={item.type === "error" ? "alert" : "status"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
      className={cn(
        "floating-surface pointer-events-auto flex flex-col gap-2 rounded-lg border border-border/70 px-4 py-3",
        "animate-in fade-in-0 slide-in-from-right-2 duration-150 motion-reduce:animate-none"
      )}
    >
      <div className="flex items-start gap-3">
        <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", config.className)} />
        <span className="min-w-0 flex-1 break-words text-sm font-medium leading-6">{item.text}</span>
        <button
          type="button"
          onClick={() => onClose(item.id)}
          className="shrink-0 rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={closeLabel}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* 文件列表 */}
      {item.files && item.files.length > 0 && (
        <div className="ml-8 flex flex-col gap-1 max-h-32 overflow-y-auto">
          {item.files.map((file, index) => (
            <div key={index} className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <File className="h-3 w-3 shrink-0" />
              <span className="truncate">{file}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ToastContainer() {
  const { t } = useI18n();
  const toasts = useSyncExternalStore(
    subscribeToToasts,
    getToastSnapshot,
    getToastSnapshot,
  );

  const handleClose = useCallback((id: number) => {
    removeToast(id);
  }, []);

  if (toasts.length === 0 || typeof document === "undefined") return null;

  return createPortal(
    <div className="pointer-events-none fixed bottom-4 right-4 z-[9999] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2">
      {toasts.slice(0, MAX_VISIBLE_TOASTS).map((item) => (
        <ToastItem
          key={item.id}
          item={item}
          onClose={handleClose}
          closeLabel={t("关闭")}
        />
      ))}
    </div>,
    document.body,
  );
}
