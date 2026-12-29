import type { ComponentType } from 'react';
import type { ConnectionFailure, SSHConfig } from '@/types/terminal';

export interface ReviewScene {
  scene: string;
  title: readonly [string, string];
  sessionId?: string;
}
export interface ReviewPanelProps {
  onStart: (scene: ReviewScene, afterClose?: () => void) => void;
}
export interface ShellState {
  cwd: string;
  history: string[];
  started: number;
  detach: (end: boolean) => void;
}

// Populated only by an explicitly activated local candidate. A workspace
// change recreates the document and drops every hook and in-memory state.
export const review: {
  Panel?: ComponentType<ReviewPanelProps>;
  Transfers?: ComponentType<{host: string; path: string; selected: string[]; unavailable: boolean}>;
  useRevision?: () => number;
  authorize?: (config: SSHConfig, signal: AbortSignal) => Promise<ConnectionFailure | 'cancel' | void>;
  resolve?: (transferId: string, requestId: string, overwrite: boolean) => void;
  cancel?: (transferId: string) => void;
  shell?: (sessionId: string) => ShellState | undefined;
  repository?: { path: string; local: string };
} = {};
