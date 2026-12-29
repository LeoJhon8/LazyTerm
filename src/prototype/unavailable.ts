import { review } from './review/runtime';

function unavailable(): never { throw new Error('LazyTerm Prototype: this operation is unavailable; no external action was performed.'); }
export async function fetch(..._args: unknown[]): Promise<Response> { return unavailable(); }
function configFile(path: unknown) {
  const repo = review.repository;
  if (!repo || path !== repo.path + '/lazy-term-config.json') return unavailable();
  return repo;
}
export async function readTextFile(path: unknown): Promise<string> { return configFile(path).local; }
export async function writeTextFile(path: unknown, value: string): Promise<void> { configFile(path).local = value; }
export async function readDir(..._args: unknown[]): Promise<never[]> { return unavailable(); }
export async function stat(..._args: unknown[]): Promise<never> { return unavailable(); }
export async function exists(..._args: unknown[]): Promise<boolean> { return unavailable(); }
// Cancelling unsupported pickers preserves their callers' existing cancel handling.
export async function open(..._args: unknown[]): Promise<null> { return null; }
export async function save(..._args: unknown[]): Promise<null> { return null; }
export async function openUrl(..._args: unknown[]): Promise<void> { return unavailable(); }
export async function checkGitRepo(path: unknown): Promise<boolean> {
  return review.repository && path === review.repository.path ? true : unavailable();
}
export async function commitAndPushGitRepo(..._args: unknown[]): Promise<void> { return unavailable(); }
export async function pullGitRepo(..._args: unknown[]): Promise<void> { return unavailable(); }
