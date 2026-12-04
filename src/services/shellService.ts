import { invokeTauri } from "@/services/tauri";
import type { ShellInfo } from "@/types/shell";

export interface LocalTerminalDirectory {
  path: string;
  wslDistribution: string | null;
}

export function isWslShell(shell: string): boolean {
  return /^wsl\.exe(?:\s|$)/i.test(shell);
}

export function getWslShellDistribution(shell: string): string | undefined {
  return /^wsl\.exe\s+(?:-d|--distribution)\s+(.+)$/i.exec(shell)?.[1].trim();
}

export function parseWslNetworkPath(path: string): { distribution: string; path: string } | undefined {
  const match = /^(?:\\\\\?\\UNC\\|\\\\)(?:wsl\.localhost|wsl\$)\\([^\\]+)(?:\\(.*))?$/i
    .exec(path.replaceAll("/", "\\"));
  if (!match) return;
  return { distribution: match[1], path: "/" + (match[2] ?? "").replaceAll("\\", "/") };
}

export function getLocalTerminalDirectory(shell: string): Promise<LocalTerminalDirectory> {
  return invokeTauri<LocalTerminalDirectory>("get_local_terminal_directory", { shell }, {
    scope: "FE/service/shell",
  });
}

let pendingShells: Promise<ShellInfo[]> | null = null;

export function getAvailableShells(): Promise<ShellInfo[]> {
  if (!pendingShells) {
    pendingShells = invokeTauri<ShellInfo[]>("get_available_shells", undefined, {
      scope: "FE/service/shell",
    }).finally(() => {
      pendingShells = null;
    });
  }

  return pendingShells;
}
