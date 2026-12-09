// Backend de arquivos do app desktop: chama os comandos Rust (src-tauri/src/fsops.rs).

import { Channel, invoke } from '@tauri-apps/api/core';
import type { CopyFileOptions, DirEntry, FsBackend, StatInfo } from './access';

/** Erros do Rust chegam como string; vira Error para o resto do app. */
async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw e instanceof Error ? e : new Error(String(e));
  }
}

export const tauriBackend: FsBackend = {
  readDir: (path) => call<DirEntry[]>('read_dir', { path }),
  walk: (path, shallow) => call('walk_dir', { path, shallow }),
  stat: (path) => call<StatInfo | null>('stat_path', { path }),
  readText: (path) => call<string>('read_text', { path }),
  readBytes: async (path) => new Uint8Array(await call<ArrayBuffer>('read_bytes', { path })),
  writeText: (path, text) => call('write_text', { path, text }),
  mkdirs: (path) => call('make_dirs', { path }),
  remove: (path, recursive) => call('remove_path', { path, recursive }),
  copySmall: (from, to) => call('copy_small', { from, to }),
  copyFile: (src: string, dst: string, o: CopyFileOptions) => {
    const onProgress = new Channel<number>();
    onProgress.onmessage = (n) => o.onProgress?.(n);
    return call<number>('copy_file', { token: o.token, src, dst, chunkBytes: o.chunkBytes, limitBps: o.limitBps, onProgress });
  },
  copyPause: (paused) => call('copy_pause', { paused }),
  copyCancel: (token) => call('copy_cancel', { token }),
};

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}
