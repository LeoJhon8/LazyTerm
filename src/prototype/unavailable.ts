import { completion } from './assistant';
import { configFile, isRepository } from './repository';

function unavailable(): never { throw new Error('LazyTerm Prototype: this operation is unavailable; no external action was performed.'); }
export async function fetch(url: string, init?: RequestInit): Promise<Response> {
  if (init) return completion(url, init);
  return unavailable();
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
  return isRepository(path) ? true : unavailable();
}
export async function commitAndPushGitRepo(..._args: unknown[]): Promise<void> { return unavailable(); }
export async function pullGitRepo(..._args: unknown[]): Promise<void> { return unavailable(); }
