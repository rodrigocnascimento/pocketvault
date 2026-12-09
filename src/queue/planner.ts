// Transforma jogos/pastas selecionados em jobs de cópia (lista de arquivos por jogo).

import { walk } from '../fs/access';
import type { Game, SystemScan } from '../scan/types';
import type { MediaField } from '../xml/gamelist';
import type { CopyFileSpec, Job } from './types';

export interface MediaChoice {
  images: boolean;
  videos: boolean;
  marquees: boolean;
  manuals: boolean;
}

export const DEFAULT_MEDIA_CHOICE: MediaChoice = { images: true, videos: true, marquees: true, manuals: false };

export function mediaCategory(f: MediaField): keyof MediaChoice {
  if (f === 'video') return 'videos';
  if (f === 'marquee' || f === 'wheel') return 'marquees';
  if (f === 'manual') return 'manuals';
  return 'images';
}

let nextJobId = 1;

/** Tamanho que um jogo vai ocupar com as opções de mídia atuais. */
export function gameCopySize(scan: SystemScan, g: Game, choice: MediaChoice): number {
  let size = g.romSize;
  const seen = new Set<string>();
  for (const [field, rel] of Object.entries(g.media) as [MediaField, string][]) {
    if (!choice[mediaCategory(field)] || seen.has(rel)) continue;
    seen.add(rel);
    size += scan.files.get(rel)?.size ?? 0;
  }
  return size;
}

export function planGame(
  scan: SystemScan,
  g: Game,
  dstRoot: FileSystemDirectoryHandle | null,
  choice: MediaChoice,
  move: boolean,
): Job {
  const files: CopyFileSpec[] = [];
  const seen = new Set<string>();
  const add = (rel: string, mediaField?: MediaField) => {
    if (seen.has(rel)) return;
    const info = scan.files.get(rel);
    if (!info) return;
    seen.add(rel);
    files.push({ rel, size: info.size, src: info.handle, mediaField });
  };
  // ROM primeiro (descritor .cue/.m3u por último para que o jogo só "apareça" completo)
  const roms = [...g.romFiles];
  if (g.kind === 'file' && roms.length > 1) roms.push(roms.shift()!);
  for (const r of roms) add(r);
  for (const [field, rel] of Object.entries(g.media) as [MediaField, string][]) {
    if (choice[mediaCategory(field)]) add(rel, field);
  }
  return {
    id: nextJobId++,
    kind: 'game',
    label: g.name,
    system: scan.system,
    srcRoot: scan.dir,
    dstRoot,
    files,
    game: g,
    status: 'pending',
    totalBytes: files.reduce((s, f) => s + f.size, 0),
    bytesDone: 0,
    filesDone: 0,
    mediaOk: {},
    move,
  };
}

/** Cópia de uma pasta inteira (ex.: "bios" ou um sistema completo com o gamelist original). */
export async function planFolderCopy(
  srcDir: FileSystemDirectoryHandle,
  dstDir: FileSystemDirectoryHandle | null,
  label: string,
  move: boolean,
  onProgress?: (n: number) => void,
): Promise<Job> {
  const { files } = await walk(srcDir, { onProgress });
  const specs: CopyFileSpec[] = files
    .filter((f) => !/^(thumbs\.db|\.ds_store|desktop\.ini)$/i.test(f.name))
    .map((f) => ({ rel: f.rel, size: f.size, src: f.handle }));
  // gamelist.xml por último, depois de todas as ROMs
  specs.sort((a, b) => Number(/(^|\/)gamelist\.xml$/i.test(a.rel)) - Number(/(^|\/)gamelist\.xml$/i.test(b.rel)));
  return {
    id: nextJobId++,
    kind: 'folder-copy',
    label: `📁 ${label} (pasta inteira)`,
    system: label,
    srcRoot: srcDir,
    dstRoot: dstDir,
    files: specs,
    status: 'pending',
    totalBytes: specs.reduce((s, f) => s + f.size, 0),
    bytesDone: 0,
    filesDone: 0,
    mediaOk: {},
    move,
  };
}
