// Sistema de arquivos em memória para os testes: implementa o FsBackend (o mesmo contrato
// dos comandos Rust) sobre árvores MockDir. Cada MockDir de topo ganha um caminho próprio
// ("/mock1/psx", ...) e asDir() devolve a Dir correspondente.

import { CANCELLED, Dir, setBackend, type CopyFileOptions, type DirEntry, type FsBackend, type StatInfo } from '../src/fs/access';

let clock = 1;

export class MockFile {
  readonly kind = 'file' as const;
  data: Uint8Array;
  mtime = clock++;
  constructor(public name: string, data: Uint8Array | string = new Uint8Array()) {
    this.data = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  }
}

const roots = new Map<string, MockDir>();
let rootSeq = 0;

export class MockDir {
  readonly kind = 'directory' as const;
  children = new Map<string, MockDir | MockFile>();
  /** caminho absoluto (só para diretórios de topo criados pelo teste) */
  readonly path: string;
  constructor(public name: string, register = true) {
    this.path = `/mock${++rootSeq}/${name}`;
    if (register) roots.set(this.path, this);
  }
  /** helper: cria arquivo em caminho relativo */
  put(rel: string, data: Uint8Array | string) {
    const segs = rel.split('/');
    let d: MockDir = this;
    for (const s of segs.slice(0, -1)) {
      let c = d.children.get(s);
      if (!c) d.children.set(s, (c = new MockDir(s, false)));
      d = c as MockDir;
    }
    d.children.set(segs[segs.length - 1], new MockFile(segs[segs.length - 1], data));
  }
  get(rel: string): MockFile | MockDir | undefined {
    let d: MockDir | MockFile | undefined = this;
    for (const s of rel.split('/')) d = d && d.kind === 'directory' ? d.children.get(s) : undefined;
    return d;
  }
}

export const asDir = (d: MockDir) => new Dir(d.path);

/** contadores de acesso ao "disco" (para testar o cache) */
export const memStats = { ops: 0, reads: 0 };

function locate(path: string): { root: MockDir; segs: string[] } {
  for (const [p, root] of roots) {
    if (path === p) return { root, segs: [] };
    if (path.startsWith(p + '/')) return { root, segs: path.slice(p.length + 1).split('/').filter(Boolean) };
  }
  throw new Error(`ENOENT: ${path}`);
}

function node(path: string): MockDir | MockFile | undefined {
  try {
    const { root, segs } = locate(path);
    return segs.length ? root.get(segs.join('/')) : root;
  } catch {
    return undefined;
  }
}

function parentOf(path: string, create: boolean): { dir: MockDir; name: string } {
  const { root, segs } = locate(path);
  const name = segs.pop();
  if (!name) throw new Error(`Caminho inválido: ${path}`);
  let d = root;
  for (const s of segs) {
    let c = d.children.get(s);
    if (!c && create) d.children.set(s, (c = new MockDir(s, false)));
    if (!c || c.kind !== 'directory') throw new Error(`ENOENT: ${path}`);
    d = c;
  }
  return { dir: d, name };
}

function fileAt(path: string): MockFile {
  const n = node(path);
  if (!n || n.kind !== 'file') throw new Error(`ENOENT: ${path}`);
  return n;
}

const tick = () => new Promise((r) => setTimeout(r, 0));
const copyState = { paused: false, cancelledUpto: 0 };

export const memBackend: FsBackend = {
  async readDir(path) {
    memStats.ops++;
    const d = node(path);
    if (!d || d.kind !== 'directory') throw new Error(`ENOENT: ${path}`);
    return [...d.children.values()].map((c): DirEntry => ({ name: c.name, kind: c.kind, size: c.kind === 'file' ? c.data.length : 0 }));
  },
  async walk(path, shallow) {
    memStats.ops++;
    const d = node(path);
    if (!d || d.kind !== 'directory') throw new Error(`ENOENT: ${path}`);
    const files: { rel: string; name: string; size: number }[] = [];
    const dirs: string[] = [];
    const stack: [MockDir, string][] = [[d, '']];
    while (stack.length) {
      const [cur, prefix] = stack.pop()!;
      for (const c of cur.children.values()) {
        const rel = prefix ? `${prefix}/${c.name}` : c.name;
        if (c.kind === 'directory') {
          dirs.push(rel);
          if (!shallow) stack.push([c, rel]);
        } else files.push({ rel, name: c.name, size: c.data.length });
      }
    }
    return { files, dirs };
  },
  async stat(path): Promise<StatInfo | null> {
    memStats.ops++;
    const n = node(path);
    if (!n) return null;
    return n.kind === 'file' ? { size: n.data.length, mtime: n.mtime, isDir: false } : { size: 0, mtime: 0, isDir: true };
  },
  async readText(path) {
    memStats.ops++;
    memStats.reads++;
    return new TextDecoder().decode(fileAt(path).data);
  },
  async readBytes(path) {
    memStats.ops++;
    memStats.reads++;
    return fileAt(path).data.slice();
  },
  async writeText(path, text) {
    memStats.ops++;
    const { dir, name } = parentOf(path, true);
    dir.children.set(name, new MockFile(name, text));
  },
  async mkdirs(path) {
    memStats.ops++;
    const { root, segs } = locate(path);
    let d = root;
    for (const s of segs) {
      let c = d.children.get(s);
      if (!c) d.children.set(s, (c = new MockDir(s, false)));
      if (c.kind !== 'directory') throw new Error(`Não é pasta: ${path}`);
      d = c;
    }
  },
  async remove(path, recursive) {
    memStats.ops++;
    const { dir, name } = parentOf(path, false);
    const n = dir.children.get(name);
    if (!n) throw new Error(`ENOENT: ${path}`);
    if (n.kind === 'directory' && n.children.size && !recursive) throw new Error(`Pasta não vazia: ${path}`);
    dir.children.delete(name);
  },
  async copySmall(from, to) {
    memStats.ops++;
    const data = fileAt(from).data.slice();
    const { dir, name } = parentOf(to, true);
    dir.children.set(name, new MockFile(name, data));
  },
  async copyFile(src: string, dst: string, o: CopyFileOptions) {
    memStats.ops++;
    const data = fileAt(src).data;
    const { dir, name } = parentOf(dst, true);
    const out = new Uint8Array(data.length);
    let written = 0;
    // em blocos, cedendo o laço de eventos a cada um (pausa/cancelamento entram aqui)
    for (;;) {
      await tick();
      while (copyState.paused && copyState.cancelledUpto < o.token) await new Promise((r) => setTimeout(r, 1));
      if (copyState.cancelledUpto >= o.token) throw new Error(CANCELLED);
      if (written >= data.length) break;
      const n = Math.min(o.chunkBytes, data.length - written);
      out.set(data.subarray(written, written + n), written);
      written += n;
      o.onProgress?.(written);
    }
    dir.children.set(name, new MockFile(name, out)); // só aparece completo
    return written;
  },
  async copyPause(paused) {
    copyState.paused = paused;
  },
  async copyCancel(token) {
    copyState.cancelledUpto = Math.max(copyState.cancelledUpto, token);
  },
};

setBackend(memBackend);
