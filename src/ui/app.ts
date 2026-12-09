// Estado central do app + configurações persistidas.

import { CopyQueue } from '../queue/copyQueue';
import { DEFAULT_QUEUE_OPTIONS, type Job, type LogLevel, type QueueOptions } from '../queue/types';
import { DEFAULT_MEDIA_CHOICE, type MediaChoice } from '../queue/planner';
import { DEFAULT_GAMELIST_OPTIONS, flushJobs, mergeIntoDestination, type GamelistWriteOptions } from '../gamelist/writer';
import type { BaseInfo } from '../scan/base';
import type { SystemScan } from '../scan/types';
import { tryGetDir, tryGetFile } from '../fs/access';
import { driveInfo, listDrives, locateHandle, type DriveInfo } from '../fs/disk';
import { fmtBytes, GB } from '../util/format';

/** Espaço do cartão alvo: lido automaticamente (API local) ou informado à mão. */
export interface SpaceInfo {
  known: boolean;
  source: 'auto' | 'manual' | null;
  totalBytes: number;
  freeBytes: number;
  reserveBytes: number;
  /** livre - reserva */
  usableBytes: number;
}

export interface Settings {
  queue: QueueOptions;
  media: MediaChoice;
  gamelist: GamelistWriteOptions;
  move: boolean;
  /** espaço informado manualmente por nome de alvo */
  space: Record<string, { capacityGB: number; freeGB: number }>;
  reservePct: number;
  /** apelidos das pastas (o navegador mostra só "\\" para a raiz de um drive) */
  labels: { base: string; target: string };
  hideEmptyDirs: boolean;
  /** drive escolhido para cada alvo (quando a detecção automática não acha) */
  targetDrive: Record<string, string>;
}

const KEY = 'r36s-rom-manager:settings';

function loadSettings(): Settings {
  const def: Settings = {
    queue: { ...DEFAULT_QUEUE_OPTIONS },
    media: { ...DEFAULT_MEDIA_CHOICE },
    gamelist: { ...DEFAULT_GAMELIST_OPTIONS },
    move: false,
    space: {},
    reservePct: 10,
    labels: { base: '', target: '' },
    hideEmptyDirs: true,
    targetDrive: {},
  };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return {
      ...def,
      ...raw,
      queue: { ...def.queue, ...raw.queue, dryRun: false },
      media: { ...def.media, ...raw.media },
      gamelist: { ...def.gamelist, ...raw.gamelist },
      labels: { ...def.labels, ...raw.labels },
      targetDrive: { ...raw.targetDrive },
      move: false, // modo mover nunca volta ligado sozinho
    };
  } catch {
    return def;
  }
}

type Listener = () => void;

export class App {
  base: FileSystemDirectoryHandle | null = null;
  target: FileSystemDirectoryHandle | null = null;
  baseInfo: BaseInfo | null = null;
  /** 'single' = a pasta base já é a pasta de um sistema */
  mode: 'base' | 'single' = 'base';
  scans = new Map<string, SystemScan>();
  selection = new Map<string, Set<number>>();
  settings = loadSettings();
  dryRunXml = new Map<string, string>();
  step: 1 | 2 = 1;
  logs: { t: Date; msg: string; level: LogLevel }[] = [];

  /** null = ainda não testado; false = página sem a API local (só informação manual) */
  diskApi: boolean | null = null;
  drives: DriveInfo[] = [];
  /** drive do alvo, com a última leitura */
  disk: { root: string; label: string; totalBytes: number; freeBytes: number; at: Date; auto: boolean } | null = null;
  diskError = '';
  diskBusy = false;
  /** bytes gravados desde que o espaço manual foi informado (para estimar o livre) */
  private manualCopied = 0;

  private listeners = new Map<string, Set<Listener>>();

  queue = new CopyQueue({
    onJob: () => this.emit('jobs'),
    onLog: (m, l) => this.log(m, l),
    onStats: () => this.emit('stats'),
    onState: () => this.emit('queueState'),
    onFlush: (jobs) => this.flushGamelists(jobs),
    beforeJob: (job) => this.checkBeforeJob(job),
    onJobDone: (job) => {
      if (job.status === 'verified' && !this.disk) this.manualCopied += job.totalBytes;
    },
  });

  constructor() {
    this.queue.options = this.settings.queue;
  }

  on(evt: string, fn: Listener) {
    if (!this.listeners.has(evt)) this.listeners.set(evt, new Set());
    this.listeners.get(evt)!.add(fn);
  }

  emit(evt: string) {
    this.listeners.get(evt)?.forEach((fn) => fn());
  }

  saveSettings() {
    localStorage.setItem(KEY, JSON.stringify(this.settings));
    this.emit('settings');
  }

  log(msg: string, level: LogLevel = 'info') {
    this.logs.push({ t: new Date(), msg, level });
    if (this.logs.length > 2000) this.logs.splice(0, this.logs.length - 2000);
    this.emit('log');
  }

  goto(step: 1 | 2) {
    this.step = step;
    this.emit('step');
  }

  selected(system: string): Set<number> {
    let s = this.selection.get(system);
    if (!s) this.selection.set(system, (s = new Set()));
    return s;
  }

  /** Nome amigável da pasta (apelido > nome; raiz de drive vira "Raiz do drive"). */
  displayName(which: 'base' | 'target'): string {
    const h = which === 'base' ? this.base : this.target;
    const label = this.settings.labels[which]?.trim();
    if (label) return label;
    if (!h) return '';
    return isDriveRoot(h) ? 'Raiz de um drive' : h.name;
  }

  totalSelected(): number {
    let n = 0;
    for (const s of this.selection.values()) n += s.size;
    return n;
  }

  /** Nome do sistema -> handle da pasta de origem */
  async sourceDirFor(system: string): Promise<FileSystemDirectoryHandle | null> {
    if (!this.base) return null;
    if (this.mode === 'single') return this.base;
    return tryGetDir(this.base, system);
  }

  /** Pasta do sistema no alvo; cria se `create` (nunca em dry-run). */
  async targetDirFor(system: string, create: boolean): Promise<FileSystemDirectoryHandle | null> {
    if (!this.target) return null;
    if (this.mode === 'single') return this.target;
    if (create) return this.target.getDirectoryHandle(system, { create: true });
    return tryGetDir(this.target, system);
  }

  spaceFor(): { capacityGB: number; freeGB: number } {
    const key = this.target?.name ?? '';
    return this.settings.space[key] ?? { capacityGB: 0, freeGB: 0 };
  }

  setSpace(v: { capacityGB: number; freeGB: number }) {
    const key = this.target?.name ?? '';
    this.settings.space[key] = v;
    this.manualCopied = 0;
    this.saveSettings();
    this.emit('disk');
  }

  // ---------------------------------------------------------------- espaço em disco

  space(): SpaceInfo {
    let total = 0;
    let free = 0;
    let source: SpaceInfo['source'] = null;
    if (this.disk) {
      total = this.disk.totalBytes;
      free = this.disk.freeBytes;
      source = 'auto';
    } else {
      const m = this.spaceFor();
      if (m.capacityGB > 0 && m.freeGB > 0) {
        total = m.capacityGB * GB;
        free = Math.max(0, m.freeGB * GB - this.manualCopied);
        source = 'manual';
      }
    }
    const reserve = total * (this.settings.reservePct / 100);
    return { known: source !== null, source, totalBytes: total, freeBytes: free, reserveBytes: reserve, usableBytes: Math.max(0, free - reserve) };
  }

  /** Descobre sozinho qual drive é o alvo e lê capacidade/livre. */
  async detectDisk() {
    this.disk = null;
    this.diskError = '';
    if (!this.target) return this.emit('disk');
    this.diskBusy = true;
    this.emit('disk');
    try {
      const drives = await listDrives();
      this.diskApi = drives !== null;
      this.drives = drives ?? [];
      if (!drives) return;
      const found = await locateHandle(this.target);
      const remembered = this.settings.targetDrive[this.target.name];
      const root = found?.root ?? (remembered && drives.some((d) => d.root === remembered) ? remembered : '');
      if (!root) {
        this.diskError = 'Não consegui descobrir sozinho qual drive é o alvo. Escolha na lista.';
        return;
      }
      this.setDiskFromList(root, !!found);
      if (found) this.log(`Cartão detectado: ${this.driveName(root)} · livre ${fmtBytes(this.disk!.freeBytes)} de ${fmtBytes(this.disk!.totalBytes)}`, 'info');
    } finally {
      this.diskBusy = false;
      this.emit('disk');
    }
  }

  driveName(root: string): string {
    const d = this.drives.find((x) => x.root === root);
    return d?.label ? `${root} (${d.label})` : root;
  }

  private setDiskFromList(root: string, auto: boolean) {
    const d = this.drives.find((x) => x.root === root);
    if (!d) return;
    this.disk = { root, label: d.label, totalBytes: d.totalBytes, freeBytes: d.freeBytes, at: new Date(), auto };
  }

  /** Usuário escolheu o drive manualmente na lista. */
  async chooseDrive(root: string) {
    if (!this.target) return;
    if (!root) {
      this.disk = null;
      return this.emit('disk');
    }
    this.settings.targetDrive[this.target.name] = root;
    this.saveSettings();
    this.setDiskFromList(root, false);
    this.diskError = '';
    await this.refreshDisk();
  }

  /** Relê o espaço livre do drive do alvo. false = não deu (cartão removido?). */
  async refreshDisk(): Promise<boolean> {
    if (!this.disk) {
      if (this.diskApi !== false) {
        const drives = await listDrives();
        this.diskApi = drives !== null;
        this.drives = drives ?? [];
      }
      this.emit('disk');
      return false;
    }
    try {
      const info = await driveInfo(this.disk.root);
      this.disk = { ...this.disk, ...info, at: new Date() };
      this.diskError = '';
      return true;
    } catch (e) {
      this.diskError = `Não consegui ler ${this.disk.root}: ${(e as Error).message}`;
      return false;
    } finally {
      this.emit('disk');
    }
  }

  /** Motivo para NÃO iniciar a fila (ou null se pode). Dry-run não grava, então passa. */
  async canStartQueue(): Promise<string | null> {
    if (this.queue.options.dryRun) return null;
    if (this.disk && !(await this.refreshDisk())) return this.diskError;
    const sp = this.space();
    if (!sp.known) return 'O espaço do cartão é obrigatório antes de copiar. Abra "Espaço" no rodapé da aba 1 e escolha o drive (ou informe à mão).';
    const need = this.queue.pendingBytes();
    if (need > sp.usableBytes)
      return `A fila (${fmtBytes(need)}) não cabe no cartão: livre ${fmtBytes(sp.freeBytes)}, reserva ${fmtBytes(sp.reserveBytes)}. Tire jogos da fila ou libere espaço.`;
    return null;
  }

  async startQueue(): Promise<string | null> {
    const why = await this.canStartQueue();
    if (why) {
      this.log(why, 'error');
      return why;
    }
    void this.queue.start();
    return null;
  }

  /** Antes de cada jogo: relê o livre do cartão e pausa se o próximo jogo não couber. */
  private async checkBeforeJob(job: Job): Promise<string | null> {
    if (this.queue.options.dryRun) return null;
    if (this.disk && !(await this.refreshDisk())) return `${this.diskError} Fila pausada.`;
    const sp = this.space();
    if (!sp.known) return 'Espaço do cartão desconhecido. Fila pausada.';
    if (job.totalBytes > sp.usableBytes)
      return `Espaço insuficiente para "${job.label}" (${fmtBytes(job.totalBytes)}): livre ${fmtBytes(sp.freeBytes)}, reserva ${fmtBytes(sp.reserveBytes)}. Fila pausada.`;
    return null;
  }

  private async flushGamelists(jobs: Job[]) {
    const opts = { ...this.settings.gamelist, dryRun: this.queue.options.dryRun };
    const xmls = await flushJobs(jobs, opts);
    if (opts.dryRun) {
      for (const [sys, xml] of xmls) this.dryRunXml.set(sys, xml);
      this.emit('dryrun');
      return;
    }
    // modo mover: tirar da origem as entradas dos jogos movidos
    const moved = new Map<string, { dir: FileSystemDirectoryHandle; rels: string[] }>();
    for (const j of jobs) {
      if (!j.move || j.kind !== 'game' || !j.game) continue;
      let m = moved.get(j.system);
      if (!m) moved.set(j.system, (m = { dir: j.srcRoot, rels: [] }));
      m.rels.push(j.game.rel);
    }
    for (const [sys, m] of moved) {
      if (!(await tryGetFile(m.dir, 'gamelist.xml'))) continue;
      await mergeIntoDestination(m.dir, sys, [], { ...opts, renameDb: false }, m.rels);
    }
  }
}

export function isDriveRoot(h: FileSystemHandle): boolean {
  return h.name === '' || h.name === '\\' || h.name === '/' || /^[a-zA-Z]:\\?$/.test(h.name);
}
