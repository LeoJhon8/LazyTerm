import { LoaderCircle } from "lucide-react";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

export const feedbackTone = {
  info: "text-muted-foreground",
  success: "text-success",
  warning: "text-warning",
  error: "text-error-foreground",
} as const;

export type Feedback = { type: keyof typeof feedbackTone; text: string };

export function FeedbackText({ result, className }: { result: Feedback; className?: string }) {
  return (
    <div role={result.type === "error" ? "alert" : "status"} className={cn("break-words", feedbackTone[result.type], className)}>
      {result.text}
    </div>
  );
}

export type LoadState = "loading" | "ready" | "error";

export function ListFeedback({ state, empty, source }: {
  state: LoadState;
  empty: boolean;
  source: "shell" | "serial";
}) {
  const { t } = useI18n();
  if (state === "ready" && !empty) return null;
  if (state === "error") {
    const text = source === "shell" ? t("获取 Shell 列表失败") : t("获取串口列表失败");
    return <FeedbackText className="text-xs" result={{ type: "error", text }} />;
  }
  return (
    <div role="status" className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {state === "loading" ? (
        <><LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />{t("加载中...")}</>
      ) : source === "shell" ? t("未检测到可用的终端") : t("未检测到可用串口，可手动输入")}
    </div>
  );
}
