// Cliente da mini API de disco (server/diskApi.ts, embutida no `npm run dev`).

export interface DriveInfo {
  root: string;
  label: string;
  type: string;
  totalBytes: number;
  freeBytes: number;
}

async function getJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body?.error ?? `HTTP ${r.status}`);
    return body as T;
  } finally {
    clearTimeout(t);
  }
}

/** null = API indisponível (ex.: página aberta sem o servidor do projeto) */
export async function listDrives(): Promise<DriveInfo[] | null> {
  try {
    const r = await getJson<{ drives: DriveInfo[] }>('/api/disk/drives');
    return Array.isArray(r.drives) ? r.drives : null;
  } catch {
    return null;
  }
}

export async function driveInfo(root: string): Promise<{ totalBytes: number; freeBytes: number }> {
  return getJson(`/api/disk/info?root=${encodeURIComponent(root)}`, 5000);
}

/**
 * Descobre em qual drive está a pasta alvo: grava um marcador vazio nela, pede ao servidor
 * para procurá-lo e apaga o marcador. Funciona com a raiz do drive ou uma pasta 1 nível abaixo.
 */
export async function locateHandle(dir: FileSystemDirectoryHandle): Promise<{ root: string; folder: string } | null> {
  const marker = `.r36mgr-probe-${Math.random().toString(36).slice(2, 12)}`;
  try {
    const fh = await dir.getFileHandle(marker, { create: true });
    const w = await fh.createWritable();
    await w.close();
  } catch {
    return null;
  }
  try {
    return await getJson<{ root: string; folder: string }>(`/api/disk/locate?marker=${marker}`, 15000);
  } catch {
    return null;
  } finally {
    await dir.removeEntry(marker).catch(() => {});
  }
}
