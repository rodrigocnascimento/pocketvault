// Camada de acesso ao sistema de arquivos local (File System Access API).
// Tudo que toca handles/permissões fica aqui; o resto do app trabalha com caminhos relativos.

import { mapLimit } from '../util/format';

export interface FileInfo {
  /** caminho relativo à raiz varrida, sempre com '/' */
  rel: string;
  name: string;
  size: number;
  /** ausente quando a lista veio do cache — use fileHandleFor() */
  handle?: FileSystemFileHandle;
}

export interface WalkResult {
  files: FileInfo[];
  /** subpastas (relativas), inclusive aninhadas */
  dirs: string[];
}

export function isSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function unsupportedMessage(): string {
  return (
    'Seu navegador não suporta a File System Access API (showDirectoryPicker). ' +
    'Use Google Chrome ou Microsoft Edge (versão 86+) no computador, abrindo o app via http://localhost.'
  );
}

export async function pickDirectory(id: string, mode: FSPermissionMode): Promise<FileSystemDirectoryHandle | null> {
  if (!isSupported()) throw new Error(unsupportedMessage());
  try {
    return await window.showDirectoryPicker!({ id, mode });
  } catch (e) {
    if ((e as DOMException).name === 'AbortError') return null; // usuário cancelou
    if ((e as DOMException).name === 'SecurityError' || (e as DOMException).name === 'NotAllowedError') {
      throw new Error(
        'O navegador bloqueou esta pasta (pastas de sistema ou, às vezes, a raiz de um drive). ' +
          'Tente escolher uma subpasta, por exemplo F:\\roms ou F:\\psx.',
      );
    }
    throw e;
  }
}

/** Garante permissão; se ainda não concedida, pede (precisa de gesto do usuário). */
export async function ensurePermission(h: FileSystemHandle, mode: FSPermissionMode): Promise<boolean> {
  if (!h.queryPermission || !h.requestPermission) return true;
  if ((await h.queryPermission({ mode })) === 'granted') return true;
  return (await h.requestPermission({ mode })) === 'granted';
}

export async function hasPermission(h: FileSystemHandle, mode: FSPermissionMode): Promise<boolean> {
  if (!h.queryPermission) return true;
  return (await h.queryPermission({ mode })) === 'granted';
}

function splitRel(rel: string): string[] {
  return rel.replace(/\\/g, '/').split('/').filter((s) => s && s !== '.');
}

export async function getDir(
  root: FileSystemDirectoryHandle,
  rel: string,
  create = false,
): Promise<FileSystemDirectoryHandle> {
  let d = root;
  for (const seg of splitRel(rel)) d = await d.getDirectoryHandle(seg, { create });
  return d;
}

export async function tryGetDir(root: FileSystemDirectoryHandle, rel: string): Promise<FileSystemDirectoryHandle | null> {
  try {
    return await getDir(root, rel, false);
  } catch {
    return null;
  }
}

export async function getFileHandle(
  root: FileSystemDirectoryHandle,
  rel: string,
  create = false,
): Promise<FileSystemFileHandle> {
  const segs = splitRel(rel);
  const name = segs.pop();
  if (!name) throw new Error(`Caminho inválido: "${rel}"`);
  const dir = await getDir(root, segs.join('/'), create);
  return dir.getFileHandle(name, { create });
}

export async function tryGetFile(root: FileSystemDirectoryHandle, rel: string): Promise<File | null> {
  try {
    return await (await getFileHandle(root, rel)).getFile();
  } catch {
    return null;
  }
}

export async function readText(root: FileSystemDirectoryHandle, rel: string): Promise<string | null> {
  const f = await tryGetFile(root, rel);
  return f ? f.text() : null;
}

export async function writeText(root: FileSystemDirectoryHandle, rel: string, text: string): Promise<void> {
  const fh = await getFileHandle(root, rel, true);
  const w = await fh.createWritable();
  try {
    await w.write(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    await w.close();
  } catch (e) {
    await w.abort().catch(() => {});
    throw e;
  }
}

/** Copia um arquivo pequeno (ex.: backup de gamelist) dentro da mesma raiz. */
export async function copyWithin(root: FileSystemDirectoryHandle, from: string, to: string): Promise<boolean> {
  const f = await tryGetFile(root, from);
  if (!f) return false;
  const fh = await getFileHandle(root, to, true);
  const w = await fh.createWritable();
  await w.write(f);
  await w.close();
  return true;
}

export async function removePath(root: FileSystemDirectoryHandle, rel: string, recursive = false): Promise<void> {
  const segs = splitRel(rel);
  const name = segs.pop();
  if (!name) return;
  const dir = await getDir(root, segs.join('/'));
  await dir.removeEntry(name, { recursive });
}

/** Lista entradas imediatas (nome + tipo) de uma pasta. */
export async function listEntries(dir: FileSystemDirectoryHandle): Promise<{ name: string; kind: 'file' | 'directory'; handle: FileSystemHandle }[]> {
  const out: { name: string; kind: 'file' | 'directory'; handle: FileSystemHandle }[] = [];
  for await (const [name, handle] of dir.entries()) out.push({ name, kind: handle.kind, handle });
  return out;
}

export interface WalkOptions {
  /** retorna true para NÃO descer na pasta */
  skipDir?: (rel: string, name: string) => boolean;
  /** apenas o nível superior? */
  shallow?: boolean;
  /** buscar tamanhos (getFile) — custa uma chamada por arquivo */
  sizes?: boolean;
  /** tamanhos já conhecidos (cache): pula o getFile desses arquivos */
  knownSizes?: Map<string, number>;
  onProgress?: (filesSeen: number) => void;
  signal?: AbortSignal;
}

/**
 * Varre uma pasta recursivamente. A coleta de tamanhos é feita em paralelo limitado
 * (somente leitura de metadados, não afeta o cartão de destino).
 */
export async function walk(root: FileSystemDirectoryHandle, opts: WalkOptions = {}): Promise<WalkResult> {
  const pending: { rel: string; name: string; handle: FileSystemFileHandle }[] = [];
  const dirs: string[] = [];
  const stack: { dir: FileSystemDirectoryHandle; prefix: string }[] = [{ dir: root, prefix: '' }];
  while (stack.length) {
    if (opts.signal?.aborted) throw new DOMException('Varredura cancelada', 'AbortError');
    const { dir, prefix } = stack.pop()!;
    for await (const [name, handle] of dir.entries()) {
      const rel = prefix ? `${prefix}/${name}` : name;
      if (handle.kind === 'directory') {
        dirs.push(rel);
        if (!opts.shallow && !opts.skipDir?.(rel, name)) {
          stack.push({ dir: handle as FileSystemDirectoryHandle, prefix: rel });
        }
      } else {
        pending.push({ rel, name, handle: handle as FileSystemFileHandle });
        if (pending.length % 500 === 0) opts.onProgress?.(pending.length);
      }
    }
  }
  let done = 0;
  const files = await mapLimit(pending, 24, async (p) => {
    let size = 0;
    const known = opts.knownSizes?.get(p.rel);
    if (known !== undefined) size = known;
    else if (opts.sizes !== false) {
      try {
        size = (await p.handle.getFile()).size;
      } catch {
        size = 0;
      }
    }
    if (++done % 500 === 0) opts.onProgress?.(done);
    return { ...p, size } as FileInfo;
  });
  opts.onProgress?.(files.length);
  return { files, dirs };
}
