// Blob mínimo (o File do jsdom não implementa text()/arrayBuffer()).
export class FakeBlob {
  constructor(public bytes: Uint8Array, public name = '') {}
  get size() {
    return this.bytes.length;
  }
  slice(a = 0, b = this.bytes.length) {
    return new FakeBlob(this.bytes.slice(a, b), this.name);
  }
  async arrayBuffer() {
    return this.bytes.slice().buffer;
  }
  async text() {
    return new TextDecoder().decode(this.bytes);
  }
}

function readBlobText(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(b);
  });
}

// Sistema de arquivos em memória que imita FileSystemDirectoryHandle para testes.
export class MockFile {
  readonly kind = 'file' as const;
  data: Uint8Array;
  constructor(public name: string, data: Uint8Array | string = new Uint8Array()) {
    this.data = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  }
  async getFile() {
    return new FakeBlob(this.data, this.name) as unknown as File;
  }
  async createWritable() {
    const chunks: Uint8Array[] = [];
    return {
      write: async (d: ArrayBuffer | Blob | string) => {
        if (typeof d === 'string') chunks.push(new TextEncoder().encode(d));
        else if (typeof (d as ArrayBuffer).byteLength === 'number') chunks.push(new Uint8Array(d as ArrayBuffer));
        else if (d instanceof FakeBlob) chunks.push(d.bytes.slice());
        else chunks.push(new TextEncoder().encode(await readBlobText(d as Blob)));
      },
      close: async () => {
        const total = chunks.reduce((s, c) => s + c.length, 0);
        const out = new Uint8Array(total);
        let o = 0;
        for (const c of chunks) (out.set(c, o), (o += c.length));
        this.data = out;
      },
      abort: async () => {},
    };
  }
}

export class MockDir {
  readonly kind = 'directory' as const;
  children = new Map<string, MockDir | MockFile>();
  constructor(public name: string) {}
  async getDirectoryHandle(name: string, opts?: { create?: boolean }) {
    let c = this.children.get(name);
    if (!c && opts?.create) this.children.set(name, (c = new MockDir(name)));
    if (!c || c.kind !== 'directory') throw new DOMException('not found', 'NotFoundError');
    return c;
  }
  async getFileHandle(name: string, opts?: { create?: boolean }) {
    let c = this.children.get(name);
    if (!c && opts?.create) this.children.set(name, (c = new MockFile(name)));
    if (!c || c.kind !== 'file') throw new DOMException('not found', 'NotFoundError');
    return c;
  }
  async removeEntry(name: string) {
    if (!this.children.delete(name)) throw new DOMException('not found', 'NotFoundError');
  }
  async *entries(): AsyncGenerator<[string, MockDir | MockFile]> {
    for (const e of [...this.children]) yield e;
  }
  async *keys() {
    for (const k of [...this.children.keys()]) yield k;
  }
  /** helper: cria arquivo em caminho relativo */
  put(rel: string, data: Uint8Array | string) {
    const segs = rel.split('/');
    let d: MockDir = this;
    for (const s of segs.slice(0, -1)) {
      let c = d.children.get(s);
      if (!c) d.children.set(s, (c = new MockDir(s)));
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

export const asDir = (d: MockDir) => d as unknown as FileSystemDirectoryHandle;
