import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { CheckCircle, ChevronDown, XCircle, Info, X, File } from "lucide-react";
import { feedbackTone } from "@/components/ui/feedback";
import { HoverTooltip } from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";

type ToastType = "success" | "error" | "info";

interface ToastMessage {
  id: number;
  text: string;
  type: ToastType;
  files?: string[];
  technicalDetails?: string;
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

function addToast(text: string, type: ToastType, {
  files,
  technicalDetails,
}: Pick<ToastMessage, "files" | "technicalDetails"> = {}) {
  const id = ++toastIdCounter;
  const autoDismissMs = type === "error"
    ? null
    : files && files.length > 0
      ? 6000
      : 4500;
  globalToasts = [...globalToasts, { id, text, type, files, technicalDetails, autoDismissMs }];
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
  success: (text: string, files?: string[]) => addToast(text, "success", { files }),
  error: (text: string, technicalDetails?: string) => addToast(text, "error", { technicalDetails }),
  info: (text: string) => addToast(text, "info"),
};

// Toast 图标映射
const toastConfig = {
  success: {
    icon: CheckCircle,
    className: feedbackTone.success,
  },
  error: {
    icon: XCircle,
    className: feedbackTone.error,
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
  detailsLabel,
}: {
  item: ToastMessage;
  onClose: (id: number) => void;
  closeLabel: string;
  detailsLabel: string;
}) {
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const paused = hovered || focusWithin;
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsId = useId();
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
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node && event.currentTarget.contains(next))) setFocusWithin(false);
      }}
      className={cn(
        "floating-surface pointer-events-auto flex flex-col gap-2 rounded-lg border border-border/70 px-3 py-2.5",
        "animate-in fade-in-0 slide-in-from-right-2 duration-150 motion-reduce:animate-none"
      )}
    >
      <div className="flex items-start gap-2">
        <Icon className={cn("mt-0.5 size-5 shrink-0", config.className)} aria-hidden="true" />
        <span className={cn(
          "min-w-0 flex-1 self-center break-words text-pretty text-sm font-medium leading-5",
          item.type === "error" && feedbackTone.error,
        )}>
          {item.text}
        </span>
        <div className="flex shrink-0 items-center gap-0.5 text-muted-foreground">
          {item.technicalDetails && (
            <HoverTooltip content={detailsLabel}>
              <button
                type="button"
                aria-label={detailsLabel}
                aria-expanded={detailsOpen}
                aria-controls={detailsId}
                onClick={() => setDetailsOpen((open) => !open)}
                className="grid size-6 place-items-center rounded-md transition-colors hover:bg-tool-hover hover:text-foreground focus-visible:outline-focus focus-visible:outline-ring"
              >
                <ChevronDown className={cn("size-4", detailsOpen && "rotate-180")} aria-hidden="true" />
              </button>
            </HoverTooltip>
          )}
          <button
            type="button"
            onClick={() => onClose(item.id)}
            className="grid size-6 place-items-center rounded-md transition-colors hover:bg-tool-hover hover:text-foreground focus-visible:outline-focus focus-visible:outline-ring"
            aria-label={closeLabel}
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {item.technicalDetails && (
        <div
          id={detailsId}
          hidden={!detailsOpen}
          className="ml-7 min-w-0 rounded-md border border-border/60 bg-background/50 px-2.5 py-2 text-xs text-muted-foreground"
        >
          <p className="font-medium text-foreground">{detailsLabel}</p>
          <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap break-words font-mono">{item.technicalDetails}</pre>
        </div>
      )}

      {/* 文件列表 */}
      {item.files && item.files.length > 0 && (
        <div className="ml-7 flex max-h-32 flex-col gap-1 overflow-y-auto">
          {item.files.map((file, index) => (
            <div key={index} className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <File className="h-3 w-3 shrink-0" />
              <span className="truncate" title={file}>{file}</span>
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
          detailsLabel={t("技术详情")}
        />
      ))}
    </div>,
    document.body,
  );
}
