// Cache do índice da base no IndexedDB, por sistema.
// Guarda só o necessário para remontar a lista sem tocar no disco (nomes, tamanhos,
// gamelist.xml e descritores .cue/.m3u/.gdi). Os handles de arquivo NÃO são guardados:
// são resolvidos pelo caminho quando preciso (fileHandleFor / fila de cópia).

import { openDb, SCAN_STORE } from '../fs/handleStore';

export const CACHE_VERSION = 1;

export interface ScanCacheRecord {
  v: number;
  system: string;
  /** [rel, tamanho] na ordem da varredura */
  files: [string, number][];
  dirs: string[];
  gamelistXml: string | null;
  /** tamanho + data do gamelist.xml para saber se mudou */
  gamelistStamp: string | null;
  /** [rel, texto] dos .cue/.m3u/.gdi */
  descriptors: [string, string][];
  savedAt: number;
}

const BASE_KEY = '__base__';

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(SCAN_STORE, mode);
      const req = fn(t.objectStore(SCAN_STORE));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Garante que o cache é desta base; se a base mudou, apaga o cache antigo. */
export async function bindCacheToBase(base: FileSystemDirectoryHandle): Promise<void> {
  try {
    const saved = (await tx<{ handle: FileSystemDirectoryHandle }>('readonly', (s) => s.get(BASE_KEY))) ?? null;
    let same = false;
    try {
      same = !!saved?.handle && (await saved.handle.isSameEntry(base));
    } catch {
      same = false;
    }
    if (same) return;
    await tx('readwrite', (s) => void s.clear());
    await tx('readwrite', (s) => s.put({ handle: base }, BASE_KEY));
  } catch {
    /* cache é opcional */
  }
}

export async function loadScanCache(system: string): Promise<ScanCacheRecord | null> {
  try {
    const rec = await tx<ScanCacheRecord>('readonly', (s) => s.get(`sys:${system}`));
    return rec && rec.v === CACHE_VERSION ? rec : null;
  } catch {
    return null;
  }
}

export async function saveScanCache(rec: ScanCacheRecord): Promise<void> {
  try {
    await tx('readwrite', (s) => s.put(rec, `sys:${rec.system}`));
  } catch {
    /* sem espaço/IndexedDB indisponível: segue sem cache */
  }
}

export async function deleteScanCache(system?: string): Promise<void> {
  try {
    if (system) await tx('readwrite', (s) => s.delete(`sys:${system}`));
    else
      await tx('readwrite', (s) => {
        // apaga tudo menos o vínculo com a base
        const req = s.openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return;
          if (c.key !== BASE_KEY) c.delete();
          c.continue();
        };
      });
  } catch {
    /* ignora */
  }
}

/** Mesma lista de arquivos, pastas e gamelist? (a ordem da varredura não importa) */
export function sameIndex(a: ScanCacheRecord, b: ScanCacheRecord): boolean {
  if (a.gamelistStamp !== b.gamelistStamp || a.files.length !== b.files.length || a.dirs.length !== b.dirs.length) return false;
  const m = new Map(a.files);
  for (const [rel, size] of b.files) if (m.get(rel) !== size) return false;
  const d = new Set(a.dirs);
  return b.dirs.every((x) => d.has(x));
}

/** Resumo do que mudou entre dois índices (para avisar o usuário). */
export function diffSummary(a: ScanCacheRecord, b: ScanCacheRecord): { added: number; removed: number } {
  const old = new Set(a.files.map((f) => f[0]));
  const now = new Set(b.files.map((f) => f[0]));
  let added = 0;
  let removed = 0;
  for (const r of now) if (!old.has(r)) added++;
  for (const r of old) if (!now.has(r)) removed++;
  return { added, removed };
}
