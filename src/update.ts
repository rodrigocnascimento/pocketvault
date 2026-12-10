// Atualização automática (tauri-plugin-updater): procura no latest.json da última Release do GitHub,
// confere a assinatura e instala o setup novo em modo passivo (o instalador fecha e reabre o app).

import { check, type Update } from '@tauri-apps/plugin-updater';

export type UpdateCheck = { kind: 'none' } | { kind: 'available'; update: Update } | { kind: 'error'; message: string };

export async function checkForUpdate(): Promise<UpdateCheck> {
  try {
    const update = await check({ timeout: 15000 });
    return update ? { kind: 'available', update } : { kind: 'none' };
  } catch (e) {
    return { kind: 'error', message: String((e as Error)?.message ?? e) };
  }
}

/** Baixa e instala. `onProgress` recebe 0..1 (ou null se o tamanho não for conhecido). */
export async function installUpdate(update: Update, onProgress: (fraction: number | null, done: number) => void): Promise<void> {
  let total = 0;
  let done = 0;
  await update.downloadAndInstall((ev) => {
    if (ev.event === 'Started') total = ev.data.contentLength ?? 0;
    else if (ev.event === 'Progress') done += ev.data.chunkLength;
    onProgress(total ? Math.min(1, done / total) : null, done);
  });
}

