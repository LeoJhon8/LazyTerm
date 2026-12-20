import { useEffect, useState } from "react";
import { Plus, Zap } from "lucide-react";
import { IS_ANDROID } from "@/lib/platform";
import { ConnectionLogo } from "./ConnectionLogo";
import { useI18n } from "@/i18n";
import { emitNewConnection, emitQuickConnect } from "@/lib/quick-connect-event";

/**
 * Branded welcome page.
 * Entry actions are routed through SessionModule so dialogs stay centralized.
 */
export function WelcomePage() {
  const { t } = useI18n();
  const [logoSequence, setLogoSequence] = useState(0);

  useEffect(() => {
    if (!IS_ANDROID) return;
    const replay = () => {
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setLogoSequence((sequence) => sequence + 1);
      }
    };
    window.addEventListener("lazy-term-android-restart", replay);
    return () => window.removeEventListener("lazy-term-android-restart", replay);
  }, []);

  return (
    <div className="terminal-empty-state">
      <div className="terminal-empty-card welcome-card">
        <ConnectionLogo key={logoSequence} />

        <div className="welcome-heading">
          <h1 className="welcome-title">{t("一个懒人开发的全栈终端")}</h1>
        </div>

        <div className="welcome-actions">
          <button type="button" className="welcome-action-card" onClick={emitNewConnection}>
            <div className="welcome-action-icon welcome-action-icon--ssh">
              <Plus className="h-5 w-5" />
            </div>
            <div className="welcome-action-text">
              <span className="welcome-action-label">{t("新建连接")}</span>
              <span className="welcome-action-desc">{t("保存连接配置")}</span>
            </div>
          </button>

          <button type="button" className="welcome-action-card" onClick={() => emitQuickConnect()}>
            <div className="welcome-action-icon welcome-action-icon--terminal">
              <Zap className="h-5 w-5" />
            </div>
            <div className="welcome-action-text">
              <span className="welcome-action-label">{t("临时连接")}</span>
              <span className="welcome-action-desc">{t("临时连接会话")}</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
