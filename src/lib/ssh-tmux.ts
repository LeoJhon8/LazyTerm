export const TMUX_SESSION_NAME_MAX_LENGTH = 128;

export function isValidTmuxSessionName(name: string): boolean {
  return name.length <= TMUX_SESSION_NAME_MAX_LENGTH && /^[A-Za-z0-9_-]+$/.test(name);
}
