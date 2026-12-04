import type { LocalConfig } from "@/types/terminal";
import type { WorkspaceTemplateDefinition, WorkspaceTemplateSession } from "@/types/workspace-template";

export interface LegacyAiCliConfig {
  command: string;
  args?: string[];
  cwd?: string;
  nickname?: string;
}

type StoredWorkspaceSession = WorkspaceTemplateSession | (Omit<WorkspaceTemplateSession, "type" | "config"> & {
  type: "ai-cli";
  config?: { aiCliConfig?: LegacyAiCliConfig };
});

export type StoredWorkspaceTemplate = Omit<WorkspaceTemplateDefinition, "sessions"> & {
  sessions: StoredWorkspaceSession[];
};

export function migrateAiCliConfig(config: LegacyAiCliConfig, name?: string): LocalConfig {
  return {
    cwd: config.cwd,
    shell: "cmd.exe",
    nickname: name ?? (config.nickname || config.command),
    startupCommand: [config.command, ...(config.args ?? [])].join(" "),
    interactiveStartup: true,
  };
}

export function migrateWorkspaceSession(session: StoredWorkspaceSession): WorkspaceTemplateSession {
  if (session.type !== "ai-cli") return session;

  const config = session.config?.aiCliConfig;
  return {
    ...session,
    type: "local",
    cwd: config?.cwd ?? session.cwd,
    config: config && migrateAiCliConfig(config, session.title),
  };
}
