// Lembra os caminhos das pastas escolhidas (base e alvo) e abre o IndexedDB do índice.

const DB = 'r36s-rom-manager';
const STORE = 'handles';
/** índice da base por sistema (ver scan/scanCache.ts) */
export const SCAN_STORE = 'scans';

const PATH_KEY = (which: string) => `pocketvault:path:${which}`;

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      if (!db.objectStoreNames.contains(SCAN_STORE)) db.createObjectStore(SCAN_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function savePath(which: 'base' | 'target', path: string): void {
  try {
    localStorage.setItem(PATH_KEY(which), path);
  } catch {
    /* persistência é opcional */
  }
}

export function loadPath(which: 'base' | 'target'): string | null {
  try {
    return localStorage.getItem(PATH_KEY(which));
  } catch {
    return null;
  }
}
