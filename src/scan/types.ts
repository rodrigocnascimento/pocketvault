import type { FileInfo } from '../fs/access';
import type { GamelistEntry, MediaField } from '../xml/gamelist';
import type { ScanCacheRecord } from './scanCache';

export type TargetStatus = 'unknown' | 'no' | 'yes' | 'diff';

export interface Game {
  id: number;
  kind: 'file' | 'folder';
  /** caminho relativo à pasta do sistema (sem "./") */
  rel: string;
  name: string;
  /** arquivos que compõem o jogo (principal + .bin de .cue, discos de .m3u, conteúdo de pasta) */
  romFiles: string[];
  romSize: number;
  /** mídia vinculada que existe no disco: campo -> caminho relativo */
  media: Partial<Record<MediaField, string>>;
  mediaSize: number;
  meta: GamelistEntry | null;
  target: TargetStatus;
  /** texto em minúsculas para busca */
  search: string;
}

export interface SystemScan {
  /** nome do sistema (pasta), ex.: "psx" */
  system: string;
  dir: FileSystemDirectoryHandle;
  games: Game[];
  /** todos os arquivos da pasta (rel -> info) */
  files: Map<string, FileInfo>;
  /** índice case-insensitive: rel em minúsculas -> rel real */
  lowerIndex: Map<string, string>;
  hasGamelist: boolean;
  hasGamelistDb: boolean;
  gamelistEntries: GamelistEntry[];
  /** entradas do gamelist cujo arquivo não existe */
  orphanEntries: number;
  warning?: string;
  /** dados para o cache (IndexedDB) */
  record: ScanCacheRecord;
  /** true enquanto veio do cache e ainda não foi conferido com o disco */
  fromCache?: boolean;
}
