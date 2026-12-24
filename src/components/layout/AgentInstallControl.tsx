import { useEffect, useRef, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { compareVersions } from "@/config/update-config";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n";
import { getErrorMessage } from "@/lib/errorUtils";
import type { ISessionConnector, SshAgentInstallPlan } from "@/types/terminal";

interface Props {
  connector: ISessionConnector;
  remoteVersion?: string | null;
  bundledVersion?: string;
  onInstalled: () => void;
}

export function AgentInstallControl({ connector, remoteVersion, bundledVersion, onInstalled }: Props) {
  const { t } = useI18n();
  const [plan, setPlan] = useState<SshAgentInstallPlan | null>(null);
  const [phase, setPhase] = useState<"idle" | "checking" | "installing" | "done">("idle");
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  useEffect(() => {
    setPlan(null);
    setPhase("idle");
    setError(null);
    return () => { generation.current++; };
  }, [connector]);

  function errorText(code: string) {
    switch (code) {
      case "SSH_AGENT_UNSUPPORTED_ARCH": return t("只支持 Linux ARM64、ARMv7 硬浮点和 x86_64。");
      case "SSH_AGENT_UNSAFE_PATH": return t("请检查安装路径和权限，不支持符号链接或非普通文件。");
      case "SSH_AGENT_MISSING_TOOLS": return t("远端缺少安装工具，请检查 sha256sum、mktemp 和系统基本命令。");
      case "SSH_AGENT_INSTALL_CHANGED": return t("目标或文件已变化，请重新检查后确认。");
      case "SSH_AGENT_INSTALL_UNKNOWN": return t("无法确定安装结果，请重新检查远端文件和会话列表。");
      case "SSH_AGENT_HASH_FAILED": return t("文件校验失败，请检查传输和磁盘空间后重试。");
      case "SSH_AGENT_INCOMPATIBLE": return t("Agent 无法运行，请检查架构、执行权限和 /proc/net/unix。");
      case "SSH_AGENT_INSTALL_BUSY": return t("正在处理另一个安装请求，请稍后重试。");
      default: return t("无法安装 Agent，请检查 SSH 连接、远端命令和目录权限后重试。");
    }
  }

  const updateAvailable = remoteVersion && bundledVersion && compareVersions(bundledVersion, remoteVersion) > 0;
  const installing = phase === "installing";
  const checking = phase === "checking";
  const run = async (approved?: SshAgentInstallPlan) => {
    if (!connector.isConnected || !connector.inspectAgentInstall || !connector.installAgent
      || checking || installing) return;
    const request = ++generation.current;
    setPhase(approved ? "installing" : "checking");
    setError(null);
    try {
      if (approved) {
        await connector.installAgent(approved.token);
        if (generation.current !== request) return;
        setPlan(null);
        setPhase("done");
        onInstalled();
      } else {
        const next = await connector.inspectAgentInstall();
        if (generation.current !== request) return;
        setPlan(next);
        setPhase("idle");
      }
    } catch (err) {
      if (generation.current !== request) return;
      setError(getErrorMessage(err));
      setPlan(null);
      setPhase("idle");
    }
  };

  if (!connector.inspectAgentInstall || !connector.installAgent) return null;
  const installLabel = !bundledVersion ? t("安装内置 Agent…")
    : updateAvailable ? t("更新至 v{version}…", { version: bundledVersion })
    : remoteVersion === bundledVersion ? t("重新安装…")
    : t("安装 v{version}…", { version: bundledVersion });
  return (
    <span className="min-w-0 space-y-2 break-words text-xs">
      <Button type="button" size="sm" variant={remoteVersion && !updateAvailable ? "ghost" : "outline"} disabled={checking || installing}
        onClick={() => void run()}>
        {checking ? t("正在识别远端架构…") : installLabel}
      </Button>
      {error && <span role="alert" className="block text-error-foreground">{errorText(error)}</span>}
      {phase === "done" && <span role="status" className="block text-success">{t("已安装内置 Agent。")}</span>}
      {plan && (
        <AlertDialog open onOpenChange={(open) => { if (!open && !installing) setPlan(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("通过 SSH 安装 Agent？")}</AlertDialogTitle>
              <AlertDialogDescription className="space-y-2 text-left">
                <span className="block">{t("仅为当前账号安装，不使用 sudo。安装后仍需手动创建或恢复会话。")}</span>
                <bdi className="block break-all font-mono text-xs text-foreground">
                  {plan.user}@{plan.host}:{plan.port} · Linux {plan.arch}
                </bdi>
                <bdi className="block break-all font-mono text-xs text-foreground">{plan.path}</bdi>
                <span className="block text-xs">
                  {remoteVersion && <>{t("远端 v{version}", { version: remoteVersion })} · </>}
                  {t("内置 v{version}", { version: plan.bundledVersion })}
                </span>
                {remoteVersion && compareVersions(remoteVersion, plan.bundledVersion) > 0 && (
                  <span className="block font-medium text-warning">
                    {t("远端 Agent 版本较新，继续安装可能导致降级。")}
                  </span>
                )}
                <span className="block text-xs">{t("内置文件 SHA-256")}
                  <code className="block break-all">{plan.sha256}</code>
                </span>
                {plan.existingSha256 && <>
                  <span className="block text-xs">{t("原文件 SHA-256")}
                    <code className="block break-all">{plan.existingSha256}</code>
                  </span>
                  <span className="block font-medium text-error-foreground">
                    {plan.existingSha256 === plan.sha256 ? t("现有文件与内置版本一致。确认后将重新安装。") : t("目标文件已存在，确认后将替换。正在运行的会话不会停止。")}
                  </span>
                </>}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={installing}>{t("取消")}</AlertDialogCancel>
              <AlertDialogAction variant={plan.existingSha256 ? "destructive" : "default"}
                disabled={installing || !connector.isConnected}
                onClick={(event) => { event.preventDefault(); void run(plan); }}>
                {installing ? t("正在安装 Agent…") : plan.existingSha256 ? t("确认替换") : t("确认安装")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </span>
  );
}
