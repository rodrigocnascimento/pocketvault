// Camada de acesso ao sistema de arquivos, baseada em caminhos absolutos reais
// (ex.: "C:\EASYROMS\psx", "F:\psx"). O trabalho de disco é feito por um backend:
// no app, os comandos Rust do Tauri (tauriBackend.ts); nos testes, um FS em memória.
// O resto do app trabalha com uma pasta (Dir) + caminhos relativos com '/'.

export interface DirEntry {
  name: string;
  kind: 'file' | 'directory';
  size: number;
}

export interface StatInfo {
  size: number;
  /** ms desde 1970 */
  mtime: number;
  isDir: boolean;
}

export interface CopyFileOptions {
  /** identifica a cópia para cancelar só ela */
  token: number;
  chunkBytes: number;
  /** bytes/s (0 = sem limite) */
  limitBps: number;
  onProgress?: (written: number) => void;
}

/** Erro de cancelamento vindo do backend. */
export const CANCELLED = 'CANCELLED';

export interface FsBackend {
  readDir(path: string): Promise<DirEntry[]>;
  walk(path: string, shallow: boolean): Promise<{ files: { rel: string; name: string; size: number }[]; dirs: string[] }>;
  stat(path: string): Promise<StatInfo | null>;
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  /** grava de forma atômica (temporário + rename), criando as pastas */
  writeText(path: string, text: string): Promise<void>;
  mkdirs(path: string): Promise<void>;
  remove(path: string, recursive: boolean): Promise<void>;
  copySmall(from: string, to: string): Promise<void>;
  /** copia em blocos para um temporário e troca pelo nome final; rejeita com CANCELLED ao cancelar */
  copyFile(src: string, dst: string, opts: CopyFileOptions): Promise<number>;
  copyPause(paused: boolean): Promise<void>;
  copyCancel(token: number): Promise<void>;
}

let backend: FsBackend | null = null;

export function setBackend(b: FsBackend) {
  backend = b;
}

export function fsb(): FsBackend {
  if (!backend) throw new Error('Backend de arquivos não configurado');
  return backend;
}

// ------------------------------------------------------------------ caminhos

function sepOf(path: string): string {
  return path.includes('\\') || /^[a-zA-Z]:/.test(path) ? '\\' : '/';
}

export function joinPath(base: string, rel: string): string {
  const sep = sepOf(base);
  const segs = rel.replace(/\\/g, '/').split('/').filter((s) => s && s !== '.');
  if (!segs.length) return base;
  const trimmed = base.endsWith('\\') || base.endsWith('/') ? base.slice(0, -1) : base;
  return `${trimmed}${sep}${segs.join(sep)}`;
}

/** Raiz do drive de um caminho Windows ("F:\psx" -> "F:\"), ou '' se não for um. */
export function driveRootOf(path: string): string {
  const m = /^([a-zA-Z]):/.exec(path);
  return m ? `${m[1].toUpperCase()}:\\` : '';
}

/** Pasta escolhida (base, alvo ou subpasta de sistema). */
export class Dir {
  readonly kind = 'directory' as const;
  constructor(readonly path: string) {}

  /** último segmento; para a raiz de um drive, a própria raiz ("F:\") */
  get name(): string {
    const p = this.path.replace(/[\\/]+$/, '');
    const i = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
    const n = i >= 0 ? p.slice(i + 1) : p;
    return n && !/^[a-zA-Z]:$/.test(n) ? n : this.path;
  }

  isDriveRoot(): boolean {
    return /^[a-zA-Z]:[\\/]?$/.test(this.path) || this.path === '/';
  }

  join(rel: string): string {
    return joinPath(this.path, rel);
  }

  child(rel: string): Dir {
    return new Dir(this.join(rel));
  }
}

export function samePath(a: string, b: string): boolean {
  const n = (p: string) => p.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
  return n(a) === n(b);
}

// ------------------------------------------------------------------ helpers sobre uma pasta

export interface FileInfo {
  /** caminho relativo à raiz varrida, sempre com '/' */
  rel: string;
  name: string;
  size: number;
}

export interface WalkResult {
  files: FileInfo[];
  /** subpastas (relativas), inclusive aninhadas */
  dirs: string[];
}

export async function tryGetDir(root: Dir, rel: string): Promise<Dir | null> {
  const p = root.join(rel);
  const st = await fsb().stat(p);
  return st?.isDir ? new Dir(p) : null;
}

/** Cria (se preciso) e devolve a subpasta. */
export async function ensureDir(root: Dir, rel: string): Promise<Dir> {
  const p = root.join(rel);
  await fsb().mkdirs(p);
  return new Dir(p);
}

/** Informações do arquivo, ou null se não existir (ou for pasta). */
export async function statFile(root: Dir, rel: string): Promise<StatInfo | null> {
  const st = await fsb().stat(root.join(rel));
  return st && !st.isDir ? st : null;
}

export async function readText(root: Dir, rel: string): Promise<string | null> {
  if (!(await statFile(root, rel))) return null;
  return fsb().readText(root.join(rel));
}

export async function writeText(root: Dir, rel: string, text: string): Promise<void> {
  await fsb().writeText(root.join(rel), text);
}

/** Copia um arquivo pequeno (ex.: backup de gamelist) dentro da mesma raiz. */
export async function copyWithin(root: Dir, from: string, to: string): Promise<boolean> {
  if (!(await statFile(root, from))) return false;
  await fsb().copySmall(root.join(from), root.join(to));
  return true;
}

export async function removePath(root: Dir, rel: string, recursive = false): Promise<void> {
  if (!rel.replace(/[\\/.]/g, '')) throw new Error('Caminho inválido para apagar');
  await fsb().remove(root.join(rel), recursive);
}

/** Lista entradas imediatas (nome + tipo) de uma pasta. */
export async function listEntries(dir: Dir): Promise<DirEntry[]> {
  return fsb().readDir(dir.path);
}

export interface WalkOptions {
  /** apenas o nível superior? */
  shallow?: boolean;
  onProgress?: (filesSeen: number) => void;
  signal?: AbortSignal;
}

/** Varre uma pasta recursivamente (feito no backend, com tamanhos). */
export async function walk(root: Dir, opts: WalkOptions = {}): Promise<WalkResult> {
  if (opts.signal?.aborted) throw new DOMException('Varredura cancelada', 'AbortError');
  const r = await fsb().walk(root.path, !!opts.shallow);
  if (opts.signal?.aborted) throw new DOMException('Varredura cancelada', 'AbortError');
  opts.onProgress?.(r.files.length);
  return r;
}
