import type { ShellInfo } from '@/types/shell';
import { review } from './review/runtime';

export async function invokeTauri<T>(command: string, _args?: Record<string, unknown>, _options?: unknown): Promise<T> {
  if (typeof _args?.transferId === 'string') {
    if (command === 'resolve_sftp_conflict' && review.resolve &&
        typeof _args.requestId === 'string' && typeof _args.overwrite === 'boolean') {
      return review.resolve(_args.transferId, _args.requestId, _args.overwrite) as T;
    }
    if (command === 'cancel_sftp_transfer' && review.cancel) return review.cancel(_args.transferId) as T;
  }
  if (command === 'get_available_shells') {
    return [{ name: 'Prototype Shell', path: 'prototype', icon_type: 'terminal' }] as ShellInfo[] as T;
  }
  if (command === 'list_serial_ports') return ['COM3', 'COM7'] as T;
  if (command === 'set_android_ssh_session_count') return undefined as T;
  throw new Error(`LazyTerm Prototype: ${command} is unavailable. No backend operation was performed.`);
}
export function invokeTauriSerialized<T>(_queue: string, command: string, args?: Record<string, unknown>, options?: unknown): Promise<T> {
  return invokeTauri(command, args, options);
}
export function invokeTauriBackground(command: string, args?: Record<string, unknown>, options?: unknown): void {
  void invokeTauri(command, args, options).catch(() => undefined);
}
