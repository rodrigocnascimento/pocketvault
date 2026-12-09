// Fila de cópia sequencial e "gentil" com o cartão SD.
// - Um arquivo por vez, um jogo por vez (ROM + mídias antes de avançar).
// - Pausa entre arquivos/jogos, limite de velocidade opcional, leitura/escrita em blocos.
// - Pausar / Retomar / Cancelar. Cada arquivo é copiado pelo backend (Rust) num temporário que
//   só vira o arquivo final depois de completo: cancelar descarta só o arquivo em andamento.
// - Verificação pós-cópia por tamanho em bytes.

import { CANCELLED, fsb, removePath, statFile } from '../fs/access';
import { sleep } from '../util/format';
import type { CopyFileSpec, Job, JobStatus, LogLevel, QueueOptions, QueueState, QueueStats } from './types';
import { DEFAULT_QUEUE_OPTIONS } from './types';

export interface QueueEvents {
  onJob?: (job: Job) => void;
  onLog?: (msg: string, level: LogLevel) => void;
  onStats?: (s: QueueStats) => void;
  onState?: (s: QueueState) => void;
  /** chamado para gravar gamelists (checkpoint, pausa, cancelamento e fim) */
  onFlush?: (jobs: Job[]) => Promise<void>;
  /** checagem antes de cada jogo; devolver um motivo pausa a fila (ex.: espaço insuficiente) */
  beforeJob?: (job: Job) => Promise<string | null>;
  /** jogo terminado (qualquer status) */
  onJobDone?: (job: Job) => void;
}

class Cancelled extends Error {
  constructor() {
    super('Cancelado');
  }
}

function isDiskFull(e: unknown): boolean {
  const err = e as DOMException;
  return err?.name === 'QuotaExceededError' || /no space|disk full|quota|espaço/i.test(String(err?.message ?? ''));
}

export class CopyQueue {
  jobs: Job[] = [];
  options: QueueOptions = { ...DEFAULT_QUEUE_OPTIONS };
  state: QueueState = 'idle';

  private abort: AbortController | null = null;
  private paused = false;
  private resumeWaiters: (() => void)[] = [];
  private samples: { t: number; bytes: number }[] = [];
  private doneBytesSession = 0;
  private currentFile?: string;
  private currentFileProgress?: number;
  private completedSinceFlush = 0;
  private consecutiveErrors = 0;
  /** cópia em andamento no backend (0 = nenhuma) */
  private currentToken = 0;
  private static nextToken = 0;

  constructor(private events: QueueEvents = {}) {}

  // ---------------------------------------------------------------- API

  add(jobs: Job[]) {
    const existing = new Set(this.jobs.filter((j) => j.status === 'pending').map((j) => this.jobKey(j)));
    let added = 0;
    for (const j of jobs) {
      if (existing.has(this.jobKey(j))) continue;
      this.jobs.push(j);
      added++;
    }
    this.emitStats();
    return added;
  }

  removePending(ids?: Set<number>) {
    if (this.state === 'running' || this.state === 'paused') {
      this.jobs = this.jobs.filter((j) => !(j.status === 'pending' && (!ids || ids.has(j.id))));
    } else {
      this.jobs = this.jobs.filter((j) => (ids ? !ids.has(j.id) : j.status !== 'pending'));
    }
    this.emitStats();
  }

  clearFinished() {
    this.jobs = this.jobs.filter((j) => j.status === 'pending' || j.status === 'copying');
    this.emitStats();
  }

  /** Recoloca jobs com erro/cancelados como pendentes. */
  retryFailed() {
    for (const j of this.jobs) {
      if (j.status === 'error' || j.status === 'cancelled') {
        j.status = 'pending';
        j.error = undefined;
        j.bytesDone = 0;
        j.filesDone = 0;
        this.events.onJob?.(j);
      }
    }
    this.emitStats();
  }

  async start() {
    if (this.state === 'running' || this.state === 'paused') return;
    this.abort = new AbortController();
    this.paused = false;
    this.samples = [];
    this.consecutiveErrors = 0;
    void fsb().copyPause(false).catch(() => {});
    this.setState('running');
    this.log(this.options.dryRun ? 'Dry-run iniciado: nada será gravado no destino.' : 'Fila iniciada.', 'info');
    try {
      for (;;) {
        // procura o próximo pendente a cada volta: a fila pode mudar durante a execução
        const job = this.jobs.find((j) => j.status === 'pending');
        if (!job || this.abort.signal.aborted) break;
        const block = await this.events.beforeJob?.(job);
        if (block) {
          this.log(block, 'error');
          this.pause();
          await this.gate(); // espera o usuário retomar (e checa de novo) ou cancelar
          continue;
        }
        if (this.abort.signal.aborted) break;
        await this.runJob(job);
        this.events.onJobDone?.(job);
        if (this.abort.signal.aborted) break;
        const st = job.status as JobStatus;
        if (st === 'verified' || st === 'skipped' || st === 'simulated') {
          this.completedSinceFlush++;
          if (this.options.checkpointEvery > 0 && this.completedSinceFlush >= this.options.checkpointEvery) {
            await this.flush('checkpoint');
          }
        }
        if (this.hasPending()) await this.wait(this.options.delayGameMs);
      }
    } catch (e) {
      if (!(e instanceof Cancelled)) this.log(`Erro inesperado na fila: ${(e as Error).message}`, 'error');
    } finally {
      const cancelled = this.abort?.signal.aborted;
      await this.flush(cancelled ? 'cancelamento' : 'fim');
      this.currentFile = undefined;
      this.currentFileProgress = undefined;
      this.setState(cancelled ? 'idle' : 'finished');
      this.log(cancelled ? 'Fila cancelada. O que já foi verificado continua no destino.' : 'Fila concluída.', cancelled ? 'warn' : 'ok');
      this.emitStats();
    }
  }

  pause() {
    if (this.state !== 'running') return;
    this.paused = true;
    void fsb().copyPause(true).catch(() => {});
    this.setState('paused');
    this.log('Pausado (o bloco em andamento termina de ser gravado).', 'warn');
    void this.flush('pausa');
  }

  resume() {
    if (this.state !== 'paused') return;
    this.paused = false;
    void fsb().copyPause(false).catch(() => {});
    this.setState('running');
    this.log('Retomado.', 'info');
    this.resumeWaiters.splice(0).forEach((r) => r());
  }

  cancel() {
    if (this.state !== 'running' && this.state !== 'paused') return;
    this.setState('stopping');
    this.abort?.abort();
    if (this.currentToken) void fsb().copyCancel(this.currentToken).catch(() => {});
    void fsb().copyPause(false).catch(() => {});
    this.paused = false;
    this.resumeWaiters.splice(0).forEach((r) => r());
  }

  stats(): QueueStats {
    let totalBytes = 0;
    let doneBytes = 0;
    let doneJobs = 0;
    let errorJobs = 0;
    for (const j of this.jobs) {
      totalBytes += j.totalBytes;
      doneBytes += j.status === 'pending' ? 0 : j.status === 'copying' ? j.bytesDone : j.totalBytes;
      if (j.status === 'verified' || j.status === 'skipped' || j.status === 'simulated') doneJobs++;
      if (j.status === 'error') errorJobs++;
    }
    const speed = this.speed();
    const remaining = this.jobs
      .filter((j) => j.status === 'pending' || j.status === 'copying')
      .reduce((s, j) => s + (j.totalBytes - j.bytesDone), 0);
    const pendingJobs = this.jobs.filter((j) => j.status === 'pending').length;
    const pendingFiles = this.jobs.filter((j) => j.status === 'pending').reduce((s, j) => s + j.files.length, 0);
    const delays = pendingJobs * this.options.delayGameMs + pendingFiles * this.options.delayFileMs;
    const etaMs = speed > 0 ? (remaining / speed) * 1000 + delays : NaN;
    return {
      totalJobs: this.jobs.length,
      doneJobs,
      errorJobs,
      totalBytes,
      doneBytes,
      speed,
      etaMs,
      currentFile: this.currentFile,
      currentFileProgress: this.currentFileProgress,
    };
  }

  pendingBytes(): number {
    return this.jobs.filter((j) => j.status === 'pending' || j.status === 'copying').reduce((s, j) => s + j.totalBytes - j.bytesDone, 0);
  }

  // ---------------------------------------------------------------- internos

  private jobKey(j: Job) {
    return `${j.kind}|${j.system}|${j.game?.rel ?? j.label}|${j.dstRoot?.name ?? ''}`;
  }

  private hasPending() {
    return this.jobs.some((j) => j.status === 'pending');
  }

  private async runJob(job: Job) {
    job.status = 'copying';
    job.bytesDone = 0;
    job.filesDone = 0;
    job.mediaOk = {};
    this.events.onJob?.(job);
    let skippedAll = true;
    const copied: CopyFileSpec[] = [];
    try {
      for (let i = 0; i < job.files.length; i++) {
        const spec = job.files[i];
        await this.gate();
        const result = await this.copyWithRetry(job, spec);
        if (result !== 'skipped') skippedAll = false;
        copied.push(spec);
        if (spec.mediaField) job.mediaOk[spec.mediaField] = spec.rel;
        job.filesDone++;
        this.events.onJob?.(job);
        if (i < job.files.length - 1) await this.wait(this.options.delayFileMs);
      }
      job.status = this.options.dryRun ? 'simulated' : skippedAll && job.files.length > 0 ? 'skipped' : 'verified';
      job.bytesDone = job.totalBytes;
      this.consecutiveErrors = 0;
      this.log(
        `${job.status === 'skipped' ? '↷ Já existia' : job.status === 'simulated' ? '◌ Simulado' : '✔ Verificado'}: ${job.label} (${job.files.length} arquivo${job.files.length === 1 ? '' : 's'})`,
        'ok',
      );
      if (job.move && !this.options.dryRun) await this.deleteSources(job, copied);
    } catch (e) {
      if (e instanceof Cancelled || (e as DOMException)?.name === 'AbortError') {
        job.status = 'cancelled';
        job.error = copied.length ? 'Cancelado no meio — arquivos já gravados ficaram; rode de novo para completar.' : 'Cancelado';
      } else {
        job.status = 'error';
        job.error = (e as Error)?.message ?? String(e);
        this.consecutiveErrors++;
        this.log(`✖ Erro em ${job.label}: ${job.error}`, 'error');
        if (isDiskFull(e)) {
          this.log('Destino sem espaço. Fila pausada — libere espaço ou troque o destino.', 'error');
          this.pause();
        } else if (this.consecutiveErrors >= 3) {
          this.log('3 erros seguidos (cartão removido?). Fila pausada por segurança.', 'error');
          this.pause();
        }
      }
    } finally {
      this.events.onJob?.(job);
      this.emitStats();
    }
  }

  private async copyWithRetry(job: Job, spec: CopyFileSpec): Promise<'copied' | 'skipped'> {
    const before = job.bytesDone;
    try {
      return await this.copyFile(job, spec);
    } catch (e) {
      if (e instanceof Cancelled || (e as DOMException)?.name === 'AbortError' || isDiskFull(e)) throw e;
      this.log(`Falha em ${spec.rel}: ${(e as Error).message} — tentando de novo em 2s…`, 'warn');
      job.bytesDone = before;
      await this.wait(2000);
      return this.copyFile(job, spec);
    }
  }

  private async copyFile(job: Job, spec: CopyFileSpec): Promise<'copied' | 'skipped'> {
    const signal = this.abort!.signal;
    if (signal.aborted) throw new Cancelled();
    this.currentFile = `${job.system}/${spec.rel}`;
    this.currentFileProgress = 0;
    const baseDone = job.bytesDone;

    const src = await statFile(job.srcRoot, spec.rel);
    if (!src) throw new Error(`Arquivo não encontrado na origem: ${spec.rel}`);
    if (src.size !== spec.size) {
      job.totalBytes += src.size - spec.size;
      spec.size = src.size;
    }

    const existing = job.dstRoot ? await statFile(job.dstRoot, spec.rel) : null;
    if (this.options.skipExisting && existing && existing.size === src.size) {
      job.bytesDone = baseDone + src.size;
      this.emitStats();
      return 'skipped';
    }

    if (this.options.dryRun) {
      job.bytesDone = baseDone + src.size;
      this.emitStats();
      return 'copied';
    }

    const dstRoot = job.dstRoot;
    if (!dstRoot) throw new Error('Pasta de destino indisponível');
    await this.gate();
    const token = ++CopyQueue.nextToken;
    this.currentToken = token;
    const chunkBytes = Math.max(64 * 1024, Math.round(this.options.chunkMB * 1024 * 1024));
    const limitBps = this.options.speedLimitMBs > 0 ? Math.round(this.options.speedLimitMBs * 1024 * 1024) : 0;
    let written = 0;
    try {
      // o Rust grava num temporário (.pvpart), força para o disco e só então troca pelo nome final
      await fsb().copyFile(job.srcRoot.join(spec.rel), dstRoot.join(spec.rel), {
        token,
        chunkBytes,
        limitBps,
        onProgress: (n) => {
          const delta = n - written;
          if (delta <= 0) return;
          written = n;
          job.bytesDone = baseDone + written;
          this.doneBytesSession += delta;
          this.sample();
          this.currentFileProgress = src.size ? written / src.size : 1;
          this.emitStats();
        },
      });
    } catch (e) {
      if (signal.aborted || String((e as Error)?.message ?? e).includes(CANCELLED)) throw new Cancelled();
      throw e;
    } finally {
      this.currentToken = 0;
    }
    if (written < src.size) {
      this.doneBytesSession += src.size - written;
      job.bytesDone = baseDone + src.size;
    }

    if (this.options.verify) {
      const out = await statFile(dstRoot, spec.rel);
      if (!out || out.size !== src.size) {
        throw new Error(`Verificação falhou em ${spec.rel}: destino ${out?.size ?? 0} bytes, origem ${src.size} bytes`);
      }
    }
    return 'copied';
  }

  private async deleteSources(job: Job, copied: CopyFileSpec[]) {
    let n = 0;
    for (const spec of copied) {
      try {
        await removePath(job.srcRoot, spec.rel);
        n++;
      } catch (e) {
        this.log(`Não consegui apagar da origem: ${spec.rel} (${(e as Error).message})`, 'warn');
      }
    }
    if (job.game?.kind === 'folder') await removePath(job.srcRoot, job.game.rel, true).catch(() => {});
    this.log(`Movido: ${n} arquivo(s) removido(s) da origem para ${job.label}.`, 'info');
  }

  private async flush(reason: string) {
    if (!this.events.onFlush) return;
    const done = this.jobs.filter((j) => j.status === 'verified' || j.status === 'skipped' || j.status === 'simulated');
    if (!done.length) return;
    this.completedSinceFlush = 0;
    try {
      await this.events.onFlush(done);
      this.log(`gamelist.xml atualizado (${reason}).`, 'info');
    } catch (e) {
      this.log(`Falha ao gravar gamelist.xml: ${(e as Error).message}`, 'error');
    }
  }

  private async gate() {
    while (this.paused && !this.abort?.signal.aborted) {
      await new Promise<void>((r) => this.resumeWaiters.push(r));
    }
    if (this.abort?.signal.aborted) throw new Cancelled();
  }

  private async wait(ms: number) {
    if (ms > 0) await sleep(ms, this.abort?.signal);
    await this.gate();
  }

  private sample() {
    const t = performance.now();
    this.samples.push({ t, bytes: this.doneBytesSession });
    while (this.samples.length > 2 && t - this.samples[0].t > 5000) this.samples.shift();
  }

  private speed(): number {
    if (this.samples.length < 2) return 0;
    const a = this.samples[0];
    const b = this.samples[this.samples.length - 1];
    const dt = (b.t - a.t) / 1000;
    return dt > 0 ? (b.bytes - a.bytes) / dt : 0;
  }

  private lastStatsEmit = 0;
  private emitStats() {
    const now = performance.now();
    if (now - this.lastStatsEmit < 120 && this.state === 'running') return;
    this.lastStatsEmit = now;
    this.events.onStats?.(this.stats());
  }

  private setState(s: QueueState) {
    this.state = s;
    this.events.onState?.(s);
    this.events.onStats?.(this.stats());
  }

  private log(msg: string, level: LogLevel) {
    this.events.onLog?.(msg, level);
  }
}
