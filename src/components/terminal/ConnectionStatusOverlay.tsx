import { useEffect, useLayoutEffect, useState, type ReactNode } from "react";
import { ConnectionLogo } from "@/components/layout/ConnectionLogo";
import { LoaderCircle, RefreshCcw } from "lucide-react";
import { getConnectionErrorPresentation } from "@/services/connectionErrorService";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import type { SessionConnectionStatus, SessionProtocol } from "@/types/terminal";

export interface ConnectionStatusOverlayProps {
  sessionType: SessionProtocol;
  animatedSessionId?: string;
  status: SessionConnectionStatus;
  protocol: string;
  target: string;
  details?: Array<{ label: string; value: string }>;
  description?: string;
  onReconnect?: () => void;
  reconnectLabel?: string;
  zIndexClass?: string;
}

function RetryWait({ retryAt }: { retryAt?: number }) {
  const { t } = useI18n();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (retryAt === undefined || retryAt <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(100, retryAt - now));
    return () => window.clearTimeout(timer);
  }, [retryAt, now]);
  if (retryAt === undefined) return t("等待网络恢复...");
  if (retryAt <= now) return t("正在排队重连...");
  return t("{seconds} 秒后自动重试", { seconds: (Math.ceil((retryAt - now) / 100) / 10).toFixed(1) });
}

function TerminalConnectionTransition({ connected, label, subtitle, zIndexClass }: {
  connected: boolean;
  label: ReactNode;
  subtitle: string;
  zIndexClass: string;
}) {
  // A terminal mounted already connected (e.g. moving a pane) needs no intro.
  const [step, setStep] = useState<"hidden" | "approach" | "waiting" | "linked">(
    connected ? "hidden" : "approach",
  );
  useLayoutEffect(() => {
    if (!connected && (step === "hidden" || step === "linked")) {
      setStep("approach");
      return;
    }
    if (step === "waiting" && connected) {
      setStep("linked");
    }
  }, [connected, step]);

  useLayoutEffect(() => {
    if (step !== "approach" && step !== "linked") return;
    const next = step === "approach" ? "waiting" : "hidden";
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep(next);
      return;
    }
    const timer = window.setTimeout(() => setStep(next), step === "approach" ? 300 : 340);
    return () => window.clearTimeout(timer);
  }, [step]);

  if (step === "hidden") return null;
  return (
    <div
      className={`terminal-connection-transition pointer-events-none absolute inset-0 flex flex-col items-center justify-center bg-background px-4 ${zIndexClass}`}
      data-linked={step === "linked"}
      role="status"
    >
      <ConnectionLogo phase={step} />
      <div className="text-sm font-medium text-foreground">{label}</div>
      <div className="mt-1 max-w-full truncate text-xs text-muted-foreground">{subtitle}</div>
    </div>
  );
}

export function ConnectionStatusOverlay({
  sessionType,
  animatedSessionId,
  status,
  protocol,
  target,
  details = [],
  description,
  onReconnect,
  reconnectLabel,
  zIndexClass = "z-30",
}: ConnectionStatusOverlayProps) {
  const { t } = useI18n();
  if (status.phase === "disconnected" && status.disconnectCause === "local-exited") {
    return (
      <div className={`absolute inset-x-0 bottom-0 flex h-12 items-center justify-between gap-3 border-t border-border bg-background px-4 ${zIndexClass}`}>
        <div role="status" className="min-w-0 text-sm font-medium">
          {status.retryAttempt ? t("本地终端连续快速退出，已停止自动重启。") : t("本地终端已退出")}
        </div>
        {onReconnect && (
          <Button size="sm" variant="outline" onClick={onReconnect}>
            <RefreshCcw className="h-4 w-4" />
            {t("重新启动终端")}
          </Button>
        )}
      </div>
    );
  }
  if (status.phase === "disconnected" && status.disconnectCause) {
    const ended = status.disconnectCause === "tmux-ended" || status.disconnectCause === "agent-ended";
    const detached = status.disconnectCause === "agent-detached";
    return (
      <div className={`absolute inset-x-0 bottom-0 flex items-center justify-between gap-3 border-t border-border bg-background px-4 py-3 ${zIndexClass}`}>
        <div role="status" className="min-w-0 text-sm">
          <div className="font-medium">{detached ? t("后台会话已分离，远端任务继续运行。")
            : ended ? t("远端后台会话已结束") : t("已取消 SSH 连接")}</div>
          {ended && (
            <div className="mt-1 text-xs text-muted-foreground">
              {t("后台模式已关闭。重新连接将打开普通 SSH 会话。")}
            </div>
          )}
        </div>
        {onReconnect && (
          <Button size="sm" variant="outline" onClick={onReconnect}>
            <RefreshCcw className="h-4 w-4" />
            {t("重新连接")}
          </Button>
        )}
      </div>
    );
  }
  const isConnecting = status.phase === "connecting"
    || status.phase === "authenticating"
    || status.phase === "reconnecting";
  const isFailurePhase = status.phase === "failed" || status.phase === "disconnected";
  const isTerminalFailure = isFailurePhase && status.terminal === true;
  const isRecovering = isConnecting || (isFailurePhase && !isTerminalFailure);

  const phaseText = (() => {
    if (status.phase === "reconnecting" && status.retryPending) {
      return <RetryWait key={status.retryAt ?? "offline"} retryAt={status.retryAt} />;
    }
    if (isConnecting) {
      if (status.stage === "credentials") return t("等待输入凭据...");
      if (status.stage === "preparing") return t("正在准备连接...");
      if (status.stage === "authentication" || status.phase === "authenticating") return t("正在验证凭据...");
      if (status.stage === "session") return t("正在初始化会话...");
    }
    return status.phase === "reconnecting" || (isFailurePhase && !isTerminalFailure)
      ? t("正在重新连接...")
      : t("正在建立连接...");
  })();

  const subtitle = `${protocol} · ${target}` + (
    (status.phase === "reconnecting" || isFailurePhase) && status.retryAttempt
      ? ` · ${t("第 {count} 次自动重试", { count: status.retryAttempt })}`
      : ""
  );
  if (animatedSessionId && (isRecovering || status.phase === "connected")) {
    return (
      <TerminalConnectionTransition
        key={animatedSessionId}
        connected={status.phase === "connected"}
        label={status.phase === "connected" ? t("已连接") : phaseText}
        subtitle={subtitle}
        zIndexClass={zIndexClass}
      />
    );
  }
  if (!isRecovering && !isTerminalFailure) return null;

  if (isRecovering) {
    return (
      <div className={`pointer-events-none absolute inset-0 flex items-center justify-center bg-background/50 backdrop-blur-sm ${zIndexClass}`}>
        <div className="floating-surface flex max-w-[calc(100%-2rem)] items-center gap-3 rounded-lg border border-border/60 px-5 py-3">
          <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-primary" />
          <div className="min-w-0">
            <div className="text-sm font-medium">{phaseText}</div>
            <div className="mt-0.5 max-w-80 truncate text-xs text-muted-foreground">{subtitle}</div>
          </div>
        </div>
      </div>
    );
  }

  const title = status.phase === "failed" ? t("连接失败") : t("连接断开");
  const presentation = status.failure ? getConnectionErrorPresentation(sessionType, status.failure) : undefined;
  const technicalDetails = status.technicalDetails || presentation?.technicalDetails || description;
  const fallbackDescription = status.phase === "failed"
    ? t("连接失败，请检查主机、凭据或网络。")
    : t("与远程主机的连接已终止。");
  const diagnosticDetails = [
    { label: t("目标地址"), value: target },
    ...(status.failure ? [
      { label: t("错误代码"), value: status.failure.code },
      { label: t("连接阶段"), value: status.failure.stage },
    ] : []),
    ...details,
  ];

  return (
    <div
      className={`pointer-events-auto absolute inset-0 flex flex-col items-center overflow-y-auto overscroll-contain bg-background p-4 ${zIndexClass}`}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onPointerCancel={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onMouseUp={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <div className="my-auto flex w-full max-w-md flex-none flex-col items-center text-center">
        <ConnectionLogo phase="failed" />
        <div role="status" className="w-full">
          <h2 className="text-sm font-semibold text-error-foreground">{title}</h2>
          <p className="mt-1 truncate text-xs text-muted-foreground">{protocol} · {target}</p>
          <p className="mt-3 text-sm leading-relaxed wrap-anywhere">
            {presentation?.summary || status.reason || description || fallbackDescription}
          </p>
        </div>
        {onReconnect && (
          <Button onClick={onReconnect} size="sm" className="mt-5 h-9 min-w-32 rounded-md">
            <RefreshCcw className="h-4 w-4" />
            {reconnectLabel ?? t("重新连接")}
          </Button>
        )}
        <details className="mt-4 w-full text-left text-xs leading-relaxed text-muted-foreground">
          <summary className="mx-auto w-fit cursor-pointer hover:text-foreground">{t("技术详情")}</summary>
          <div className="mt-3 space-y-3 rounded-lg border border-border/50 bg-muted/20 p-4 wrap-anywhere">
            {!!presentation?.guidance.length && (
              <div>
                <h3 className="font-medium text-foreground">{t("建议排查")}</h3>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {presentation.guidance.map((item) => <li key={item}>{item}</li>)}
                </ul>
              </div>
            )}
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
              {diagnosticDetails.map(({ label, value }) => (
                <div key={label} className="contents">
                  <dt>{label}</dt>
                  <dd className="select-text text-foreground">{value || "-"}</dd>
                </div>
              ))}
            </dl>
            {technicalDetails && (
              <pre className="select-text whitespace-pre-wrap break-all font-mono">{technicalDetails}</pre>
            )}
          </div>
        </details>
      </div>
    </div>
  );
}
