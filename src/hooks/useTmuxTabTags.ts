import { useI18n } from "@/i18n";
import type { TerminalSession } from "@/store/tabs";
import {
  getConnectedBackgroundTagTarget,
  isConnectedBackgroundSession,
  loadConnectedBackgroundTagTarget,
  useTmuxSessionTagsStore,
} from "@/store/tmux-session-tags";

export function useTmuxTabTags(sessions: TerminalSession[]) {
  const { t } = useI18n();
  const tagsBySession = useTmuxSessionTagsStore((state) => state.tagsBySession);
  const connectedSessions = sessions.filter(isConnectedBackgroundSession);
  const lines = connectedSessions.flatMap((session) => {
    const target = getConnectedBackgroundTagTarget(session);
    const tags = target && tagsBySession[target.key];
    if (!target || !tags?.length) return [];

    const summary = t("标签：{tags}", { tags: tags.join(" · ") });
    return [connectedSessions.length > 1 ? `${target.agentName || target.name} · ${summary}` : summary];
  });

  const loadTags = () => {
    if (Object.keys(tagsBySession).length === 0) return;
    for (const session of connectedSessions) void loadConnectedBackgroundTagTarget(session.id);
  };

  return { lines, loadTags, hasConnectedTmux: connectedSessions.length > 0 };
}
