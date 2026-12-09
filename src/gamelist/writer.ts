// Geração/atualização do gamelist.xml no destino.
// - merge incremental (cópias em várias sessões não apagam o que já estava no cartão)
// - recriar a partir do que realmente existe no destino
// - backup gamelist.xml -> gamelist.xml.bak e tratamento do gamelist.db (cache)

import { copyWithin, readText, removePath, tryGetFile, writeText } from '../fs/access';
import { scanSystem } from '../scan/scanner';
import type { Game, SystemScan } from '../scan/types';
import type { Job } from '../queue/types';
import {
  basicEntry,
  isMediaField,
  normalizeGamePath,
  parseGamelist,
  serializeGamelist,
  toEsPath,
  type GamelistEntry,
  type MediaField,
} from '../xml/gamelist';

export interface GamelistWriteOptions {
  /** só campos essenciais (padrão true) */
  lean: boolean;
  /** criar gamelist.xml.bak antes da 1ª escrita na sessão */
  backup: boolean;
  /** se existir gamelist.db no destino, renomear para gamelist.db.bak (força o frontend a reconstruir) */
  renameDb: boolean;
  /** true = não grava nada, só devolve o XML */
  dryRun: boolean;
}

export const DEFAULT_GAMELIST_OPTIONS: GamelistWriteOptions = { lean: true, backup: true, renameDb: true, dryRun: false };

const backedUp = new WeakMap<FileSystemDirectoryHandle, true>();

/** Cria a entrada do jogo para o destino, mantendo só as mídias que existem lá. */
export function entryForGame(g: Game, presentMedia: Partial<Record<MediaField, string>>, meta: GamelistEntry | null = g.meta): GamelistEntry {
  const base = meta ?? basicEntry(g.rel, g.kind === 'folder' ? 'folder' : 'game');
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(base.fields)) if (!isMediaField(k)) fields[k] = v;
  fields.path = toEsPath(g.rel);
  if (!fields.name) fields.name = g.name;
  for (const [k, rel] of Object.entries(presentMedia)) if (rel) fields[k] = toEsPath(rel);
  return { tag: base.tag, fields, attrs: { ...base.attrs } };
}

async function writeGamelist(
  dst: FileSystemDirectoryHandle | null,
  entries: GamelistEntry[],
  opts: GamelistWriteOptions,
): Promise<string> {
  entries.sort((a, b) => (a.fields.name ?? '').localeCompare(b.fields.name ?? '', 'pt-BR', { sensitivity: 'base', numeric: true }));
  const xml = serializeGamelist(entries, { lean: opts.lean });
  if (opts.dryRun || !dst) return xml;
  if (opts.backup && !backedUp.has(dst)) {
    await copyWithin(dst, 'gamelist.xml', 'gamelist.xml.bak');
    backedUp.set(dst, true);
  }
  await writeText(dst, 'gamelist.xml', xml);
  if (opts.renameDb && (await tryGetFile(dst, 'gamelist.db'))) {
    await copyWithin(dst, 'gamelist.db', 'gamelist.db.bak');
    await removePath(dst, 'gamelist.db');
  }
  return xml;
}

async function readDestEntries(dst: FileSystemDirectoryHandle | null, system: string): Promise<Map<string, GamelistEntry>> {
  const text = dst ? await readText(dst, 'gamelist.xml') : null;
  const map = new Map<string, GamelistEntry>();
  if (!text) return map;
  for (const e of parseGamelist(text).entries) map.set(normalizeGamePath(e.fields.path, system).toLowerCase(), e);
  return map;
}

/**
 * Mescla as entradas novas no gamelist.xml do destino (as antigas continuam).
 * `remove` = caminhos (relativos) a retirar.
 */
export async function mergeIntoDestination(
  dst: FileSystemDirectoryHandle | null,
  system: string,
  add: GamelistEntry[],
  opts: GamelistWriteOptions,
  remove: string[] = [],
): Promise<{ xml: string; total: number }> {
  const map = await readDestEntries(dst, system);
  for (const r of remove) map.delete(r.toLowerCase());
  for (const e of add) map.set(normalizeGamePath(e.fields.path, system).toLowerCase(), e);
  const entries = [...map.values()];
  const xml = await writeGamelist(dst, entries, opts);
  return { xml, total: entries.length };
}

/** Agrupa jobs concluídos por destino/sistema e atualiza os gamelists. Retorna o XML por sistema. */
export async function flushJobs(jobs: Job[], opts: GamelistWriteOptions): Promise<Map<string, string>> {
  const groups = new Map<string, { dst: FileSystemDirectoryHandle | null; entries: GamelistEntry[] }>();
  for (const j of jobs) {
    if (j.kind !== 'game' || !j.game) continue; // cópia de pasta inteira leva o gamelist original
    let g = groups.get(j.system);
    if (!g) groups.set(j.system, (g = { dst: j.dstRoot, entries: [] }));
    g.dst ??= j.dstRoot;
    g.entries.push(entryForGame(j.game, j.mediaOk));
  }
  const out = new Map<string, string>();
  for (const [system, g] of groups) {
    const { xml } = await mergeIntoDestination(g.dst, system, g.entries, opts);
    out.set(system, xml);
  }
  return out;
}

/** Gamelist só com os jogos informados (para dry-run / exportar sem copiar). */
export function gamelistForGames(games: Game[], mediaFilter: (f: MediaField) => boolean, lean: boolean): string {
  const entries = games.map((g) => {
    const media: Partial<Record<MediaField, string>> = {};
    for (const [k, v] of Object.entries(g.media) as [MediaField, string][]) if (mediaFilter(k)) media[k] = v;
    return entryForGame(g, media);
  });
  entries.sort((a, b) => (a.fields.name ?? '').localeCompare(b.fields.name ?? '', 'pt-BR', { sensitivity: 'base', numeric: true }));
  return serializeGamelist(entries, { lean });
}

/**
 * Recria o gamelist.xml do destino a partir do que EXISTE lá:
 * metadados vêm da origem (se informada), senão do gamelist atual do destino, senão nome limpo.
 * Mídia só entra se o arquivo existir no destino.
 */
export async function regenerateDestination(
  dst: FileSystemDirectoryHandle,
  system: string,
  source: SystemScan | null,
  opts: GamelistWriteOptions,
  onProgress?: (msg: string) => void,
): Promise<{ xml: string; total: number; dstScan: SystemScan }> {
  const dstScan = await scanSystem(dst, system, (p) => onProgress?.(`${p.phase}… ${p.count}`));
  const srcByRel = new Map<string, Game>();
  if (source) for (const g of source.games) srcByRel.set(g.rel.toLowerCase(), g);

  const entries = dstScan.games.map((g) => {
    const src = srcByRel.get(g.rel.toLowerCase());
    const meta = src?.meta ?? g.meta;
    const media: Partial<Record<MediaField, string>> = { ...g.media };
    if (src?.meta) {
      for (const [k, v] of Object.entries(src.meta.fields)) {
        if (!isMediaField(k)) continue;
        const real = dstScan.lowerIndex.get(normalizeGamePath(v, system).toLowerCase());
        if (real) media[k] = real;
      }
    }
    // remove mídia que não existe no destino
    for (const [k, v] of Object.entries(media) as [MediaField, string][]) if (!dstScan.files.has(v)) delete media[k];
    return entryForGame(g, media, meta);
  });
  const xml = await writeGamelist(dst, entries, opts);
  return { xml, total: entries.length, dstScan };
}

/** Remove jogos do destino (ROM + companheiros + mídia) e tira do gamelist. */
export async function removeFromDestination(
  dstScan: SystemScan,
  games: Game[],
  opts: GamelistWriteOptions,
  log: (msg: string) => void,
): Promise<number> {
  let files = 0;
  const removed: string[] = [];
  for (const g of games) {
    const all = new Set<string>([...g.romFiles, ...Object.values(g.media).filter(Boolean) as string[]]);
    for (const rel of all) {
      try {
        await removePath(dstScan.dir, rel);
        files++;
      } catch (e) {
        log(`Não consegui apagar ${rel}: ${(e as Error).message}`);
      }
    }
    if (g.kind === 'folder') await removePath(dstScan.dir, g.rel, true).catch(() => {});
    removed.push(g.rel);
  }
  await mergeIntoDestination(dstScan.dir, dstScan.system, [], opts, removed);
  return files;
}
