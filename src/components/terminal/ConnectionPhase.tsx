import { useI18n, type TranslationKey } from "@/i18n";
import { cn } from "@/lib/utils";
import type { SessionConnectionPhase } from "@/types/terminal";
import type { TerminalSession } from "@/store/tabs";

interface PhasePresentation {
  label: TranslationKey;
  tone: string;
  busy?: boolean;
}

export const connectionPhases: Record<SessionConnectionPhase, PhasePresentation> = {
  idle: { label: "未连接", tone: "text-muted-foreground" },
  connecting: { label: "连接中", tone: "text-primary", busy: true },
  authenticating: { label: "认证中", tone: "text-primary", busy: true },
  connected: { label: "已连接", tone: "text-success" },
  reconnecting: { label: "重连中", tone: "text-warning", busy: true },
  disconnected: { label: "已断开", tone: "text-warning" },
  failed: { label: "连接失败", tone: "text-error-foreground" },
  closing: { label: "正在关闭", tone: "text-muted-foreground" },
};

export function tabConnectionPhase(sessions: TerminalSession[]): SessionConnectionPhase | undefined {
  const phases = sessions.map((session) => session.connectionStatus.phase);
  return phases.find((phase) => phase === "failed")
    ?? phases.find((phase) => phase === "disconnected")
    ?? phases.find((phase) => ["connecting", "authenticating", "reconnecting"].includes(phase))
    ?? phases[0];
}

export function ConnectionPhase({ phase, compact, className }: {
  phase: SessionConnectionPhase;
  compact?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const status = connectionPhases[phase];
  const dot = (
    <span
      aria-hidden="true"
      className={cn("size-1.5 shrink-0 rounded-full bg-current", status.tone, status.busy && "animate-pulse", className)}
    />
  );
  // 紧凑标签把阶段名称并入整项的可访问名称和提示。
  if (compact) return dot;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-xs font-medium", status.tone)}>
      {dot}
      {t(status.label)}
    </span>
  );
}
