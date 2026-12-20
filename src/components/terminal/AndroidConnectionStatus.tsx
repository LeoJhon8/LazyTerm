import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import type { SessionConnectionPhase } from "@/types/terminal";

const labels = {
  idle: "未连接",
  connecting: "连接中",
  authenticating: "认证中",
  connected: "已连接",
  reconnecting: "重连中",
  disconnected: "已断开",
  failed: "连接失败",
  closing: "正在关闭",
} as const satisfies Record<SessionConnectionPhase, string>;

export function AndroidConnectionStatus({ phase }: { phase: SessionConnectionPhase }) {
  const { t } = useI18n();
  return (
    <span className={cn(
      "inline-flex shrink-0 items-center gap-1.5 text-xs font-medium",
      phase === "connected" ? "text-success"
        : phase === "disconnected" || phase === "failed" ? "text-destructive"
        : phase === "reconnecting" ? "text-warning"
        : "text-muted-foreground",
    )}>
      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
      {t(labels[phase])}
    </span>
  );
}
