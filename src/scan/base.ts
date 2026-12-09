// Visão da pasta "base" (ex.: C:\EASYROMS) e comparação com a pasta "alvo" (ex.: F:\).

import { listEntries, type Dir } from '../fs/access';

export interface BaseDir {
  name: string;
  /** parece pasta de sistema (tem gamelist ou arquivos na raiz) */
  looksLikeSystem: boolean;
  hasGamelist: boolean;
  /** quantidade de entradas imediatas (arquivos + pastas) */
  entryCount: number;
  inTarget: boolean;
  /** entradas imediatas no alvo (0 = vazio ou inexistente) */
  targetEntryCount: number;
}

export interface BaseInfo {
  dirs: BaseDir[];
  /** arquivos soltos na raiz da base (não são copiados automaticamente) */
  rootFiles: string[];
  /** o alvo não tem nenhuma pasta/arquivo relevante */
  targetEmpty: boolean;
  /** a pasta escolhida como base parece ser a pasta de UM sistema (tem gamelist.xml ou ROMs na raiz) */
  baseIsSingleSystem: boolean;
}

const TARGET_NOISE = new Set(['system volume information', '$recycle.bin', '.trashes', '.spotlight-v100', '.fseventsd']);
/** Pastas do sistema do console (ferramentas, boot, backups): nunca aparecem nem são copiadas pelo app. */
export const HIDDEN_DIRS = new Set(['tools', 'backup', 'backups', 'alg', 'boot']);

export async function inspectBase(
  base: Dir,
  target: Dir | null,
): Promise<BaseInfo> {
  const baseEntries = await listEntries(base);
  const targetEntries = target ? (await listEntries(target)).filter((e) => !TARGET_NOISE.has(e.name.toLowerCase())) : [];
  const targetDirs = new Map(
    targetEntries.filter((e) => e.kind === 'directory').map((e) => [e.name.toLowerCase(), target!.child(e.name)]),
  );

  const dirs: BaseDir[] = [];
  for (const e of baseEntries) {
    if (e.kind !== 'directory' || TARGET_NOISE.has(e.name.toLowerCase()) || HIDDEN_DIRS.has(e.name.toLowerCase())) continue;
    const children = await listEntries(base.child(e.name));
    const hasGamelist = children.some((c) => c.kind === 'file' && c.name.toLowerCase() === 'gamelist.xml');
    const hasFiles = children.some((c) => c.kind === 'file' && !c.name.startsWith('.'));
    const tdir = targetDirs.get(e.name.toLowerCase());
    let targetEntryCount = 0;
    if (tdir) targetEntryCount = (await listEntries(tdir).catch(() => [])).length;
    dirs.push({
      name: e.name,
      looksLikeSystem: hasGamelist || hasFiles,
      hasGamelist,
      entryCount: children.length,
      inTarget: !!tdir,
      targetEntryCount,
    });
  }
  dirs.sort((a, b) => a.name.localeCompare(b.name));
  const rootFiles = baseEntries.filter((e) => e.kind === 'file').map((e) => e.name);
  const baseIsSingleSystem = rootFiles.some((n) => n.toLowerCase() === 'gamelist.xml') || (dirs.length === 0 && rootFiles.length > 0);
  return { dirs, rootFiles, targetEmpty: !!target && targetEntries.length === 0, baseIsSingleSystem };
}

