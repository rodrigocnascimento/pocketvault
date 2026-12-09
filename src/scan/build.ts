// Montagem da lista de jogos a partir dos arquivos de uma pasta de sistema.
// Puro (sem File System Access) para ser testável: recebe a lista de arquivos e os textos já lidos.

import { basename, dirname, extOf, joinRel, stripExt, cleanName } from '../util/format';
import {
  indexEntries,
  isMediaField,
  normalizeGamePath,
  parseGamelist,
  type GamelistEntry,
  type MediaField,
} from '../xml/gamelist';
import type { Game } from './types';

export interface RawFile {
  rel: string;
  size: number;
}

export interface BuildInput {
  system: string;
  files: RawFile[];
  dirs: string[];
  gamelistXml: string | null;
  /** conteúdo de .cue/.m3u/.gdi (rel -> texto) */
  descriptors: Map<string, string>;
}

export interface BuildOutput {
  games: Game[];
  entries: GamelistEntry[];
  orphanEntries: number;
  warning?: string;
}

/** Pastas de mídia conhecidas (EmulationStation, ArkOS, Skraper, Batocera...). */
export const MEDIA_DIRS = new Set([
  'images',
  'image',
  'videos',
  'video',
  'marquees',
  'marquee',
  'wheels',
  'wheel',
  'thumbnails',
  'thumbs',
  'manuals',
  'media',
  'snap',
  'snaps',
  'boxart',
  'box2dfront',
  'covers',
  'screenshots',
  'titles',
  'titleshots',
  'fanart',
  'miximages',
  'logos',
  'downloaded_images',
  'downloaded_videos',
  'downloaded_wheels',
  'downloaded_marquees',
  'downloaded_thumbnails',
  'downloaded_media',
]);

const IGNORED_FILES = new Set([
  'gamelist.xml',
  'gamelist.xml.bak',
  'gamelist.xml.old',
  'gamelist.db',
  'gamelist.db.bak',
  '.ds_store',
  'thumbs.db',
  'desktop.ini',
  '_info.txt',
  'systeminfo.txt',
]);

/** Pastas de dados de emulador / sistema que não são jogos. */
export const EMU_DATA_DIRS = new Set([
  'fbneo', 'mame2003', 'mame2003-plus', 'mame2010', 'mame2015', 'mame2016', 'cfg', 'nvram', 'hi', 'diff', 'memcard', 'inp',
  'snap', 'ppsspp', 'cdata', 'cstore', 'plates', 'backup', 'backups', 'saves', 'states', 'savestates', 'labels', 'comment',
  'ctrlr', 'samples', 'artwork', 'cheat', 'cheats', 'config', 'configs', 'box3d', 'folders',
]);

/** Extensões que nunca formam uma "pasta de categoria" de ROMs. */
const NON_ROM_EXTS = new Set(['exe', 'dll', 'dat', 'cfg', 'ini', 'txt', 'bat', 'sh', 'conf', 'json', 'xml', 'sav', 'srm', 'state', 'nfo', 'pdf', 'hi', 'nv', 'fs', 'lua', 'cpp', 'h', '']);

const DESCRIPTOR_EXTS = new Set(['cue', 'm3u', 'gdi']);
const VIDEO_EXTS = new Set(['mp4', 'mkv', 'avi', 'webm', 'mov', 'm4v']);

export function isIgnoredFile(name: string): boolean {
  const n = name.toLowerCase();
  return IGNORED_FILES.has(n) || n.startsWith('.') || n.startsWith('._');
}

/** Saves e save states do RetroArch (.srm, .sav, .state, .state1…, .state.auto): não são jogos. */
export function isSaveFile(name: string): boolean {
  return /\.(srm|sav|rtc|state\d*|state\.auto|auto)$/i.test(name);
}

export function isMediaDir(topDirName: string): boolean {
  return MEDIA_DIRS.has(topDirName.toLowerCase());
}

/** Extrai referências de arquivo de .cue / .m3u / .gdi (caminhos relativos ao próprio descritor). */
export function parseDescriptor(ext: string, text: string): string[] {
  const refs: string[] = [];
  if (ext === 'cue') {
    const re = /^\s*FILE\s+(?:"([^"]+)"|(\S+))/gim;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) refs.push(m[1] ?? m[2]);
  } else if (ext === 'm3u') {
    for (const line of text.split(/\r?\n/)) {
      const l = line.trim();
      if (l && !l.startsWith('#')) refs.push(l);
    }
  } else if (ext === 'gdi') {
    for (const line of text.split(/\r?\n/).slice(1)) {
      const m = /^\s*\d+\s+\d+\s+\d+\s+\d+\s+(?:"([^"]+)"|(\S+))/.exec(line);
      if (m) refs.push(m[1] ?? m[2]);
    }
  }
  return refs;
}

const SUFFIX_FIELD: Record<string, MediaField> = {
  image: 'image',
  thumb: 'thumbnail',
  thumbnail: 'thumbnail',
  marquee: 'marquee',
  wheel: 'marquee',
  logo: 'marquee',
  video: 'video',
  fanart: 'fanart',
  manual: 'manual',
  boxart: 'boxart',
  box: 'boxart',
  boxback: 'boxback',
  screenshot: 'image',
  titleshot: 'titleshot',
  map: 'map',
  bezel: 'bezel',
  mix: 'mix',
};

/** Decide o campo do gamelist para um arquivo de mídia pela pasta, sufixo e extensão. */
export function mediaFieldFor(rel: string): { field: MediaField; stem: string } {
  const ext = extOf(rel);
  let stem = stripExt(basename(rel)).toLowerCase();
  const m = /-(image|thumb|thumbnail|marquee|wheel|logo|video|fanart|manual|boxart|box|boxback|screenshot|titleshot|map|bezel|mix)$/.exec(stem);
  let field: MediaField | undefined;
  if (m) {
    field = SUFFIX_FIELD[m[1]];
    stem = stem.slice(0, -m[0].length);
  }
  if (!field) {
    const dirs = dirname(rel).toLowerCase();
    if (VIDEO_EXTS.has(ext)) field = 'video';
    else if (ext === 'pdf') field = 'manual';
    else if (/wheel|marquee|logo/.test(dirs)) field = 'marquee';
    else if (/thumb/.test(dirs)) field = 'thumbnail';
    else if (/fanart/.test(dirs)) field = 'fanart';
    else if (/manual/.test(dirs)) field = 'manual';
    else field = 'image';
  }
  if (field === 'video' && !VIDEO_EXTS.has(ext)) field = 'image';
  return { field, stem };
}

export function buildGames(input: BuildInput): BuildOutput {
  const { system, files, gamelistXml, descriptors } = input;
  const sizeOf = new Map<string, number>();
  const lower = new Map<string, string>();
  for (const f of files) {
    sizeOf.set(f.rel, f.size);
    lower.set(f.rel.toLowerCase(), f.rel);
  }
  const resolve = (rel: string): string | null => {
    if (sizeOf.has(rel)) return rel;
    return lower.get(rel.toLowerCase()) ?? null;
  };
  /** algum segmento da pasta (não o arquivo) é pasta de mídia */
  const inMediaDir = (rel: string) => dirname(rel).split('/').some((seg) => seg !== '' && isMediaDir(seg));

  // ---- gamelist
  let entries: GamelistEntry[] = [];
  let warning: string | undefined;
  if (gamelistXml) {
    const r = parseGamelist(gamelistXml);
    entries = r.entries;
    warning = r.warning;
  }
  const byPath = indexEntries(entries, system);
  const entryFor = (rel: string) => byPath.get(rel) ?? byPath.get(rel.toLowerCase()) ?? null;

  // ---- companheiros (.cue -> .bin, .m3u -> discos, .gdi -> tracks, .ccd/.mds)
  const companionCache = new Map<string, string[]>();
  const companionsOf = (rel: string, seen = new Set<string>()): string[] => {
    if (companionCache.has(rel)) return companionCache.get(rel)!;
    if (seen.has(rel)) return [];
    seen.add(rel);
    const ext = extOf(rel);
    const out: string[] = [];
    if (DESCRIPTOR_EXTS.has(ext)) {
      const text = descriptors.get(rel);
      if (text) {
        for (const ref of parseDescriptor(ext, text)) {
          const r = resolve(joinRel(dirname(rel), ref));
          if (r && r !== rel) {
            out.push(r, ...companionsOf(r, seen));
          }
        }
      }
    } else if (ext === 'ccd' || ext === 'mds') {
      const stem = stripExt(rel);
      for (const e of ext === 'ccd' ? ['img', 'sub'] : ['mdf']) {
        const r = resolve(`${stem}.${e}`);
        if (r) out.push(r);
      }
    }
    const uniq = [...new Set(out)];
    companionCache.set(rel, uniq);
    return uniq;
  };

  // ---- subpastas: "categoria" (cada arquivo é um jogo, ex.: "# PT-BR #", arcade/capcom),
  //      "contêiner" (só agrupa outras pastas) ou "pasta-jogo" (DOS, ScummVM...: copiada inteira)
  const directFiles = new Map<string, RawFile[]>();
  const subdirs = new Map<string, string[]>();
  for (const f of files) {
    if (isIgnoredFile(basename(f.rel)) || isSaveFile(f.rel)) continue;
    const d = dirname(f.rel);
    if (!directFiles.has(d)) directFiles.set(d, []);
    directFiles.get(d)!.push(f);
  }
  for (const d of input.dirs) {
    const parent = dirname(d);
    if (!subdirs.has(parent)) subdirs.set(parent, []);
    subdirs.get(parent)!.push(d);
  }
  const entryPaths = entries.map((e) => normalizeGamePath(e.fields.path, system).toLowerCase());
  const hasEntryInside = (d: string) => {
    const prefix = `${d.toLowerCase()}/`;
    return entryPaths.some((p) => p.startsWith(prefix));
  };
  const skippable = (d: string) => {
    const name = basename(d);
    return isMediaDir(name) || EMU_DATA_DIRS.has(name.toLowerCase()) || name.startsWith('.');
  };
  const looksLikeCategory = (d: string) => {
    const fs = directFiles.get(d) ?? [];
    if (fs.length < 3) return false;
    const count = new Map<string, number>();
    for (const f of fs) count.set(extOf(f.rel), (count.get(extOf(f.rel)) ?? 0) + 1);
    const [ext, n] = [...count].sort((x, y) => y[1] - x[1])[0];
    return n / fs.length >= 0.6 && !NON_ROM_EXTS.has(ext);
  };
  // <folder> no gamelist é só metadado da pasta; <game> apontando para pasta = pasta-jogo
  const isGameDirEntry = (d: string) => entryFor(d)?.tag === 'game';
  const isCategory = (d: string) => !skippable(d) && !isGameDirEntry(d) && (hasEntryInside(d) || looksLikeCategory(d));

  const candidates: RawFile[] = [...(directFiles.get('') ?? [])];
  const folderGameDirs: string[] = [];
  const visit = (d: string) => {
    if (skippable(d)) return;
    const fs = directFiles.get(d) ?? [];
    const subs = subdirs.get(d) ?? [];
    if (isGameDirEntry(d)) {
      folderGameDirs.push(d);
    } else if (isCategory(d)) {
      candidates.push(...fs);
      subs.forEach(visit);
    } else if (subs.some(isCategory)) {
      // contêiner de categorias: arquivos soltos só entram se parecerem ROM
      candidates.push(...fs.filter((f) => !NON_ROM_EXTS.has(extOf(f.rel))));
      subs.forEach(visit);
    } else if (fs.length === 0) {
      subs.forEach(visit);
    } else {
      folderGameDirs.push(d);
    }
  };
  (subdirs.get('') ?? []).forEach(visit);

  const consumed = new Set<string>();
  for (const c of candidates) for (const x of companionsOf(c.rel)) consumed.add(x);

  // ---- índice de mídia por "stem"
  const mediaIndex = new Map<string, Partial<Record<MediaField, string>>>();
  for (const f of files) {
    if (!inMediaDir(f.rel)) continue;
    const { field, stem } = mediaFieldFor(f.rel);
    let rec = mediaIndex.get(stem);
    if (!rec) mediaIndex.set(stem, (rec = {}));
    if (!rec[field]) rec[field] = f.rel;
  }

  const games: Game[] = [];
  const usedEntries = new Set<GamelistEntry>();
  let id = 0;

  const linkMedia = (rel: string, meta: GamelistEntry | null) => {
    const media: Partial<Record<MediaField, string>> = {};
    if (meta) {
      for (const [k, v] of Object.entries(meta.fields)) {
        if (!isMediaField(k)) continue;
        const r = resolve(normalizeGamePath(v, system));
        if (r) media[k] = r;
      }
    }
    if (Object.keys(media).length === 0) {
      const stem = stripExt(basename(rel)).toLowerCase();
      const found = mediaIndex.get(stem) ?? mediaIndex.get(basename(rel).toLowerCase());
      if (found) Object.assign(media, found);
    }
    let mediaSize = 0;
    for (const p of new Set(Object.values(media))) mediaSize += sizeOf.get(p!) ?? 0;
    return { media, mediaSize };
  };

  const pushGame = (kind: Game['kind'], rel: string, romFiles: string[]) => {
    const meta = entryFor(rel);
    if (meta) usedEntries.add(meta);
    const romSize = romFiles.reduce((s, r) => s + (sizeOf.get(r) ?? 0), 0);
    const { media, mediaSize } = linkMedia(rel, meta);
    const name = meta?.fields.name ?? cleanName(rel);
    games.push({
      id: id++,
      kind,
      rel,
      name,
      romFiles,
      romSize,
      media,
      mediaSize,
      meta,
      target: 'unknown',
      search: `${name}\u0000${rel}`.toLowerCase(),
    });
  };

  for (const c of candidates) {
    if (consumed.has(c.rel) && !entryFor(c.rel)) continue;
    pushGame('file', c.rel, [c.rel, ...companionsOf(c.rel)]);
  }

  for (const d of folderGameDirs) {
    const prefix = `${d}/`;
    const inside = files.filter((f) => f.rel.startsWith(prefix) && !isIgnoredFile(basename(f.rel)));
    if (inside.length === 0) continue;
    if (inside.every((f) => consumed.has(f.rel))) continue; // ex.: pasta .multidisc usada por .m3u
    pushGame('folder', d, inside.map((f) => f.rel));
  }

  games.sort((a, b) => NAME_COLLATOR.compare(a.name, b.name));
  games.forEach((g, i) => (g.id = i));

  const orphanEntries = entries.filter((e) => e.tag === 'game' && !usedEntries.has(e)).length;
  return { games, entries, orphanEntries, warning };
}

const NAME_COLLATOR = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
