// Utilitários puros (sem DOM) — formatação, caminhos e nomes.

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const neg = n < 0;
  let v = Math.abs(n);
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  const s = v >= 100 || i === 0 ? v.toFixed(0) : v.toFixed(v >= 10 ? 1 : 2);
  return `${neg ? '-' : ''}${s} ${units[i]}`;
}

export function fmtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return '—';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(sec).padStart(2, '0')}s`;
  return `${sec}s`;
}

export const GB = 1024 ** 3;

/** Espera `ms`, mas acorda imediatamente se o sinal for abortado. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal?.removeEventListener('abort', done);
      resolve();
    }
    signal?.addEventListener('abort', done, { once: true });
  });
}

export function extOf(name: string): string {
  const base = basename(name);
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i + 1).toLowerCase() : '';
}

export function stripExt(name: string): string {
  const i = name.lastIndexOf('.');
  const slash = name.lastIndexOf('/');
  return i > slash + 1 ? name.slice(0, i) : name;
}

export function basename(p: string): string {
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(i + 1) : p;
}

export function dirname(p: string): string {
  const i = p.lastIndexOf('/');
  return i >= 0 ? p.slice(0, i) : '';
}

/** Junta segmentos relativos resolvendo `.` e `..` (nunca sobe acima da raiz). */
export function joinRel(...parts: string[]): string {
  const out: string[] = [];
  for (const part of parts) {
    for (const seg of part.replace(/\\/g, '/').split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') out.pop();
      else out.push(seg);
    }
  }
  return out.join('/');
}

/**
 * Nome "limpo" a partir do arquivo: remove extensão, tags entre () e [],
 * troca _ por espaço e normaliza espaços.
 *   "Super Mario World (USA) [!].sfc" -> "Super Mario World"
 */
export function cleanName(fileName: string): string {
  let s = stripExt(basename(fileName));
  const original = s;
  s = s.replace(/\s*[([][^)\]]*[)\]]/g, '');
  s = s.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return s || original.trim();
}

/** Executa `fn` em `items` com no máximo `limit` promessas simultâneas (apenas leitura de metadados). */
export async function mapLimit<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export function downloadText(fileName: string, text: string, mime = 'application/xml') {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
