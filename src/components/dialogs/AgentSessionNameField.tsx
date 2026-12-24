import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n";

import { isValidTmuxSessionName, TMUX_SESSION_NAME_MAX_LENGTH } from "@/lib/ssh-tmux";
export const isValidAgentName = (name: string) => !name || isValidTmuxSessionName(name);

export function AgentSessionNameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  const { t } = useI18n();
  return (
    <label className="block space-y-1.5 text-xs">
      <span className="font-medium text-foreground">{t("后台会话名称（可选）")}</span>
      <Input value={value} maxLength={TMUX_SESSION_NAME_MAX_LENGTH} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        placeholder="codex-project" onChange={(event) => onChange(event.target.value)} />
      <span className="block text-muted-foreground">
        {t("留空使用自动 ID。名称可能在系统中可见，请勿填写敏感信息。")}
      </span>
    </label>
  );
}
