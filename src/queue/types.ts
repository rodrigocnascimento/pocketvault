import type { Game } from '../scan/types';
import type { MediaField } from '../xml/gamelist';

export type JobStatus = 'pending' | 'copying' | 'verified' | 'skipped' | 'error' | 'cancelled' | 'simulated';

export interface CopyFileSpec {
  /** caminho relativo à pasta do sistema (igual na origem e no destino) */
  rel: string;
  size: number;
  /** ausente quando o jogo veio do cache: resolvido por caminho a partir de job.srcRoot */
  src?: FileSystemFileHandle;
  /** campo de mídia, se for mídia */
  mediaField?: MediaField;
}

export interface Job {
  id: number;
  kind: 'game' | 'folder-copy';
  label: string;
  /** chave do sistema (nome da pasta) — agrupa a escrita do gamelist */
  system: string;
  srcRoot: FileSystemDirectoryHandle;
  /** null só em dry-run quando a pasta ainda não existe no alvo */
  dstRoot: FileSystemDirectoryHandle | null;
  files: CopyFileSpec[];
  game?: Game;
  status: JobStatus;
  error?: string;
  totalBytes: number;
  bytesDone: number;
  filesDone: number;
  /** mídias efetivamente presentes no destino após a cópia */
  mediaOk: Partial<Record<MediaField, string>>;
  /** apagar da origem após verificar (modo mover) */
  move: boolean;
}

export interface QueueOptions {
  delayFileMs: number;
  delayGameMs: number;
  /** limite de velocidade em MB/s (0 = sem limite) */
  speedLimitMBs: number;
  chunkMB: number;
  verify: boolean;
  skipExisting: boolean;
  dryRun: boolean;
  /** gravar gamelist a cada N jogos concluídos (0 = só ao final/pausa) */
  checkpointEvery: number;
}

export const DEFAULT_QUEUE_OPTIONS: QueueOptions = {
  delayFileMs: 250,
  delayGameMs: 500,
  speedLimitMBs: 0,
  chunkMB: 1,
  verify: true,
  skipExisting: true,
  dryRun: false,
  checkpointEvery: 50,
};

export type QueueState = 'idle' | 'running' | 'paused' | 'stopping' | 'finished';

export interface QueueStats {
  totalJobs: number;
  doneJobs: number;
  errorJobs: number;
  totalBytes: number;
  doneBytes: number;
  /** bytes/s (média móvel) */
  speed: number;
  etaMs: number;
  currentFile?: string;
  currentFileProgress?: number;
}

export type LogLevel = 'info' | 'ok' | 'warn' | 'error';
