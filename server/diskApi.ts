// Mini API local (roda dentro do próprio `npm run dev` / `npm run preview`) para ler
// capacidade e espaço livre dos drives — coisa que o navegador não informa.
//
//   GET /api/disk/drives            -> lista de drives com total/livre (+ rótulo no Windows)
//   GET /api/disk/info?root=F:\     -> total/livre de um drive
//   GET /api/disk/locate?marker=... -> acha em qual drive está um arquivo-marcador
//                                       (o app grava um marcador minúsculo no alvo para
//                                       descobrir sozinho qual letra é o cartão)
//
// Só leitura, só responde a localhost.

import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';

export interface DriveInfo {
  root: string;
  label: string;
  type: string;
  totalBytes: number;
  freeBytes: number;
}

const isWin = process.platform === 'win32';
const MARKER_RE = /^\.r36mgr-probe-[a-z0-9]{6,40}$/;

async function statDrive(root: string): Promise<{ totalBytes: number; freeBytes: number } | null> {
  try {
    const s = await fs.statfs(root);
    const total = Number(s.blocks) * Number(s.bsize);
    if (!total) return null;
    return { totalBytes: total, freeBytes: Number(s.bavail) * Number(s.bsize) };
  } catch {
    return null;
  }
}

function winVolumes(): Promise<Map<string, { label: string; type: string }>> {
  return new Promise((resolve) => {
    const map = new Map<string, { label: string; type: string }>();
    const cmd =
      'Get-Volume | Where-Object DriveLetter | Select-Object DriveLetter,FileSystemLabel,DriveType | ConvertTo-Json -Compress';
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { timeout: 6000, windowsHide: true }, (err, out) => {
      if (!err) {
        try {
          let arr = JSON.parse(String(out) || '[]');
          if (!Array.isArray(arr)) arr = [arr];
          for (const v of arr) {
            if (v?.DriveLetter) map.set(`${String(v.DriveLetter).toUpperCase()}:\\`, { label: v.FileSystemLabel ?? '', type: String(v.DriveType ?? '') });
          }
        } catch {
          /* sem rótulos */
        }
      }
      resolve(map);
    });
  });
}

async function candidateRoots(): Promise<string[]> {
  if (isWin) return 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`);
  // Linux/macOS (útil para testes): raiz + pontos de montagem de mídia removível
  const roots = new Set<string>(['/']);
  for (const base of ['/media', '/mnt', '/run/media', '/Volumes']) {
    try {
      for (const e of await fs.readdir(base, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const p = path.join(base, e.name);
        roots.add(p);
        if (base === '/run/media' || base === '/media') {
          try {
            for (const e2 of await fs.readdir(p, { withFileTypes: true })) if (e2.isDirectory()) roots.add(path.join(p, e2.name));
          } catch {
            /* ignora */
          }
        }
      }
    } catch {
      /* não existe */
    }
  }
  return [...roots];
}

let volCache: { at: number; map: Map<string, { label: string; type: string }> } | null = null;

export async function listDrives(): Promise<DriveInfo[]> {
  const roots = await candidateRoots();
  const stats = await Promise.all(roots.map(async (r) => [r, await statDrive(r)] as const));
  let vols = new Map<string, { label: string; type: string }>();
  if (isWin) {
    if (!volCache || Date.now() - volCache.at > 60_000) volCache = { at: Date.now(), map: await winVolumes() };
    vols = volCache.map;
  }
  const out: DriveInfo[] = [];
  for (const [root, st] of stats) {
    if (!st) continue;
    const v = vols.get(root);
    out.push({ root, label: v?.label ?? '', type: v?.type ?? '', ...st });
  }
  return out;
}

/** Procura o marcador na raiz de cada drive e um nível abaixo. Devolve o drive e a pasta. */
export async function locateMarker(marker: string): Promise<{ root: string; folder: string } | null> {
  if (!MARKER_RE.test(marker)) return null;
  const exists = async (p: string) => fs.access(p).then(() => true, () => false);
  for (const root of await candidateRoots()) {
    if (!(await statDrive(root))) continue;
    if (await exists(path.join(root, marker))) return { root, folder: root };
    let entries: import('node:fs').Dirent[] = [];
    try {
      entries = await fs.readdir(root, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const folder = path.join(root, e.name);
      if (await exists(path.join(folder, marker))) return { root, folder };
    }
  }
  return null;
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function isLocal(req: IncomingMessage): boolean {
  const host = String(req.headers.host ?? '').replace(/:\d+$/, '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
}

async function handle(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (!url.pathname.startsWith('/api/disk/')) return next();
  if (!isLocal(req)) return send(res, 403, { error: 'só localhost' });
  try {
    if (url.pathname === '/api/disk/drives') return send(res, 200, { platform: process.platform, drives: await listDrives() });
    if (url.pathname === '/api/disk/info') {
      const root = url.searchParams.get('root') ?? '';
      const drives = await candidateRoots();
      if (!drives.includes(root)) return send(res, 400, { error: 'drive inválido' });
      const st = await statDrive(root);
      return st ? send(res, 200, { root, ...st }) : send(res, 404, { error: 'drive não encontrado (cartão removido?)' });
    }
    if (url.pathname === '/api/disk/locate') {
      const found = await locateMarker(url.searchParams.get('marker') ?? '');
      return found ? send(res, 200, found) : send(res, 404, { error: 'marcador não encontrado' });
    }
    return send(res, 404, { error: 'rota desconhecida' });
  } catch (e) {
    return send(res, 500, { error: (e as Error).message });
  }
}

export function diskApi(): Plugin {
  return {
    name: 'r36s-disk-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => void handle(req, res, next));
    },
  };
}
