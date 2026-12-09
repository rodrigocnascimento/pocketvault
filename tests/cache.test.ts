import { describe, expect, it } from 'vitest';
import { MockDir, MockFile, asDir, memStats } from './mockfs';
import { scanSystem, scanFromCache, filePathFor } from '../src/scan/scanner';
import { fsb } from '../src/fs/access';
import { diffSummary, sameIndex } from '../src/scan/scanCache';
import { planGame, DEFAULT_MEDIA_CHOICE } from '../src/queue/planner';
import { CopyQueue } from '../src/queue/copyQueue';

function source() {
  const src = new MockDir('psx');
  src.put('Crash.cue', 'FILE "Crash.bin" BINARY');
  src.put('Crash.bin', new Uint8Array(5000).fill(7));
  src.put('Tekken.chd', new Uint8Array(1234));
  src.put('downloaded_images/Tekken.png', new Uint8Array(10));
  src.put('gamelist.xml', '<gameList><game><path>./Tekken.chd</path><name>Tekken 3</name><image>./downloaded_images/Tekken.png</image></game></gameList>');
  return src;
}


describe('cache do índice da base', () => {
  it('monta a mesma lista a partir do cache, sem tocar no disco', async () => {
    const src = source();
    const fresh = await scanSystem(asDir(src), 'psx');
    memStats.ops = 0;
    const cached = scanFromCache(asDir(src), structuredClone(fresh.record));
    expect(memStats.ops).toBe(0);
    expect(cached.games.map((g) => [g.id, g.rel, g.name, g.romSize, g.media])).toEqual(fresh.games.map((g) => [g.id, g.rel, g.name, g.romSize, g.media]));
  });

  it('conferência reaproveita tamanhos e gamelist e detecta mudanças', async () => {
    const src = source();
    const first = await scanSystem(asDir(src), 'psx');
    memStats.reads = 0;
    const again = await scanSystem(asDir(src), 'psx', undefined, undefined, first.record);
    // gamelist.xml e descritores não mudaram: nada é lido de novo (só stat)
    expect(memStats.reads).toBe(0);
    expect(sameIndex(first.record, again.record)).toBe(true);

    src.put('Spyro.chd', new Uint8Array(77));
    const changed = await scanSystem(asDir(src), 'psx', undefined, undefined, again.record);
    expect(sameIndex(again.record, changed.record)).toBe(false);
    expect(diffSummary(again.record, changed.record)).toEqual({ added: 1, removed: 0 });
    expect(changed.games.some((g) => g.rel === 'Spyro.chd')).toBe(true);
  });

  it('jogo vindo do cache copia normalmente (arquivo resolvido pelo caminho)', async () => {
    const src = source();
    const fresh = await scanSystem(asDir(src), 'psx');
    const cached = scanFromCache(asDir(src), fresh.record);
    const g = cached.games.find((x) => x.rel === 'Tekken.chd')!;
    expect((await fsb().stat(filePathFor(cached, 'Tekken.chd')))?.size).toBe(1234);
    const dst = new MockDir('psx');
    const q = new CopyQueue();
    q.options = { delayFileMs: 0, delayGameMs: 0, speedLimitMBs: 0, chunkMB: 1, verify: true, skipExisting: true, dryRun: false, checkpointEvery: 0 };
    const job = planGame(cached, g, asDir(dst), DEFAULT_MEDIA_CHOICE, false);
    q.add([job]);
    await q.start();
    expect(job.status).toBe('verified');
    expect((dst.get('Tekken.chd') as MockFile).data.length).toBe(1234);
    expect((dst.get('downloaded_images/Tekken.png') as MockFile).data.length).toBe(10);
  });
});
