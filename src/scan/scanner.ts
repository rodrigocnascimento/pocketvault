// Varredura de uma pasta de sistema via File System Access API + comparação com o destino.

import { walk, type FileInfo, listEntries, getFileHandle } from '../fs/access';
import { CACHE_VERSION, type ScanCacheRecord } from './scanCache';
import { extOf, mapLimit } from '../util/format';
import { buildGames, isMediaDir } from './build';
import type { SystemScan, TargetStatus } from './types';

export interface ScanProgress {
  phase: string;
  count: number;
}

export async function scanSystem(
  dir: FileSystemDirectoryHandle,
  system: string,
  onProgress?: (p: ScanProgress) => void,
  signal?: AbortSignal,
  /** índice anterior: reaproveita tamanhos, gamelist e descritores do que não mudou */
  cache?: ScanCacheRecord | null,
): Promise<SystemScan> {
  onProgress?.({ phase: 'Listando arquivos', count: 0 });
  const knownSizes = cache ? new Map(cache.files) : undefined;
  const { files, dirs } = await walk(dir, {
    signal,
    knownSizes,
    onProgress: (count) => onProgress?.({ phase: knownSizes ? 'Conferindo arquivos' : 'Lendo tamanhos', count }),
  });

  const fileMap = new Map<string, FileInfo>();
  const lowerIndex = new Map<string, string>();
  for (const f of files) {
    fileMap.set(f.rel, f);
    lowerIndex.set(f.rel.toLowerCase(), f.rel);
  }

  onProgress?.({ phase: 'Lendo gamelist.xml', count: files.length });
  const gamelistRel = lowerIndex.get('gamelist.xml');
  let gamelistXml: string | null = null;
  let gamelistStamp: string | null = null;
  if (gamelistRel) {
    const gf = await fileMap.get(gamelistRel)!.handle!.getFile();
    gamelistStamp = `${gamelistRel}|${gf.size}|${gf.lastModified}`;
    gamelistXml = cache && cache.gamelistStamp === gamelistStamp ? cache.gamelistXml : await gf.text();
  }

  // descritores (.cue/.m3u/.gdi) fora das pastas de mídia — arquivos pequenos
  const descFiles = files.filter((f) => {
    const ext = extOf(f.name);
    if (ext !== 'cue' && ext !== 'm3u' && ext !== 'gdi') return false;
    if (f.size > 512 * 1024) return false;
    const top = f.rel.includes('/') ? f.rel.slice(0, f.rel.indexOf('/')) : '';
    return !top || !isMediaDir(top);
  });
  const descriptors = new Map<string, string>();
  const cachedDesc = new Map(cache?.descriptors ?? []);
  let read = 0;
  await mapLimit(descFiles, 16, async (f) => {
    const old = cachedDesc.get(f.rel);
    if (old !== undefined && knownSizes?.get(f.rel) === f.size) {
      descriptors.set(f.rel, old);
      return;
    }
    try {
      descriptors.set(f.rel, await (await f.handle!.getFile()).text());
    } catch {
      /* ignora */
    }
    if (++read % 200 === 0) onProgress?.({ phase: 'Lendo .cue/.m3u/.gdi', count: read });
  });

  onProgress?.({ phase: 'Montando lista', count: files.length });
  const record: ScanCacheRecord = {
    v: CACHE_VERSION,
    system,
    files: files.map((f) => [f.rel, f.size]),
    dirs,
    gamelistXml,
    gamelistStamp,
    descriptors: [...descriptors],
    savedAt: Date.now(),
  };
  return fromRecord(dir, record, fileMap, lowerIndex);
}

/** Monta a lista de jogos direto do cache, sem tocar no disco. */
export function scanFromCache(dir: FileSystemDirectoryHandle, record: ScanCacheRecord): SystemScan {
  const fileMap = new Map<string, FileInfo>();
  const lowerIndex = new Map<string, string>();
  for (const [rel, size] of record.files) {
    const i = rel.lastIndexOf('/');
    fileMap.set(rel, { rel, name: i >= 0 ? rel.slice(i + 1) : rel, size });
    lowerIndex.set(rel.toLowerCase(), rel);
  }
  return fromRecord(dir, record, fileMap, lowerIndex);
}

function fromRecord(dir: FileSystemDirectoryHandle, record: ScanCacheRecord, fileMap: Map<string, FileInfo>, lowerIndex: Map<string, string>): SystemScan {
  const built = buildGames({
    system: record.system,
    files: record.files.map(([rel, size]) => ({ rel, size })),
    dirs: record.dirs,
    gamelistXml: record.gamelistXml,
    descriptors: new Map(record.descriptors),
  });
  const gamelistRel = lowerIndex.get('gamelist.xml');
  const system = record.system;
  return {
    system,
    dir,
    games: built.games,
    files: fileMap,
    lowerIndex,
    hasGamelist: !!gamelistRel,
    hasGamelistDb: lowerIndex.has('gamelist.db'),
    gamelistEntries: built.entries,
    orphanEntries: built.orphanEntries,
    warning: built.warning,
    record,
  };
}

/** Handle de um arquivo da varredura (resolve pelo caminho se veio do cache). */
export async function fileHandleFor(scan: SystemScan, rel: string): Promise<FileSystemFileHandle> {
  const info = scan.files.get(rel);
  if (info?.handle) return info.handle;
  const h = await getFileHandle(scan.dir, rel);
  if (info) info.handle = h;
  return h;
}

/**
 * Compara os jogos com a pasta de destino (só o arquivo principal / pasta),
 * sem varrer a mídia — rápido mesmo com milhares de jogos.
 * 'diff' = existe no destino mas com tamanho diferente (cópia incompleta?).
 */
export async function compareWithTarget(scan: SystemScan, dst: FileSystemDirectoryHandle | null): Promise<void> {
  const games = scan.games;
  if (!dst) {
    for (const g of games) g.target = 'no';
    return;
  }
  const top = new Map<string, { kind: 'file' | 'directory'; handle: FileSystemHandle }>();
  for (const e of await listEntries(dst)) top.set(e.name.toLowerCase(), e);

  await mapLimit(games, 24, async (g) => {
    let status: TargetStatus = 'no';
    try {
      if (g.kind === 'folder') {
        status = top.get(g.rel.toLowerCase())?.kind === 'directory' ? 'yes' : 'no';
      } else {
        let fh: FileSystemFileHandle | null = null;
        if (!g.rel.includes('/')) {
          const e = top.get(g.rel.toLowerCase());
          if (e?.kind === 'file') fh = e.handle as FileSystemFileHandle;
        } else {
          const segs = g.rel.split('/');
          let d = dst;
          for (const s of segs.slice(0, -1)) d = await d.getDirectoryHandle(s);
          fh = await d.getFileHandle(segs[segs.length - 1]);
        }
        if (fh) {
          const size = (await fh.getFile()).size;
          status = size === (scan.files.get(g.rel)?.size ?? size) ? 'yes' : 'diff';
        }
      }
    } catch {
      status = 'no';
    }
    g.target = status;
  });
}
