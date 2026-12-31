import { create } from 'zustand';

export const providers = ['Agent', 'tmux'] as const;
type Provider = typeof providers[number];

export interface Task {
  id: number;
  kind: Provider;
  name: string;
  sessionId?: string;
  cwd: string;
  history: string[];
  started: number;
  detach: (end: boolean) => void;
}

interface BackgroundState {
  kind: Provider;
  tasks: Task[];
  version: string;
  failed: Record<Provider, boolean>;
  tmux: boolean;
}

export const useTasks = create<BackgroundState>(() => ({
  kind: 'Agent', tasks: [], version: '', failed: { Agent: false, tmux: false }, tmux: true,
}));

export function getBackgroundTask(sessionId: string) {
  return useTasks.getState().tasks.find(task => task.sessionId === sessionId);
}
