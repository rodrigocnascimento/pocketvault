import { describe, expect, it } from 'vitest';
import { MockDir, MockFile, asDir } from './mockfs';
import { scanSystem, compareWithTarget } from '../src/scan/scanner';
import { planGame, DEFAULT_MEDIA_CHOICE } from '../src/queue/planner';
import { CopyQueue } from '../src/queue/copyQueue';
import { flushJobs, regenerateDestination, DEFAULT_GAMELIST_OPTIONS } from '../src/gamelist/writer';
import { parseGamelist } from '../src/xml/gamelist';

function source() {
  const src = new MockDir('psx');
  src.put('Crash.cue', 'FILE "Crash.bin" BINARY');
  src.put('Crash.bin', new Uint8Array(3_000_000).fill(7));
  src.put('Tekken & Co.chd', new Uint8Array(1234));
  src.put('downloaded_images/Tekken & Co.png', new Uint8Array(10));
  src.put('downloaded_videos/Tekken & Co.mp4', new Uint8Array(99));
  src.put(
    'gamelist.xml',
    '<gameList><game><path>./Tekken &amp; Co.chd</path><name>Tekken &amp; Co</name><image>./downloaded_images/Tekken &amp; Co.png</image><video>./downloaded_videos/Tekken &amp; Co.mp4</video></game></gameList>',
  );
  return src;
}

const fastOpts = { delayFileMs: 0, delayGameMs: 0, speedLimitMBs: 0, chunkMB: 1, verify: true, skipExisting: true, dryRun: false, checkpointEvery: 0 };

describe('fila de cópia', () => {
  it('copia ROM + companheiros + mídia escolhida, verifica e gera gamelist mesclado', async () => {
    const src = source();
    const dst = new MockDir('psx');
    dst.put('gamelist.xml', '<gameList><game><path>./Antigo.zip</path><name>Antigo</name></game></gameList>');
    dst.put('Antigo.zip', 'x');

    const scan = await scanSystem(asDir(src), 'psx');
    expect(scan.games.map((g) => g.rel).sort()).toEqual(['Crash.cue', 'Tekken & Co.chd']);

    const choice = { ...DEFAULT_MEDIA_CHOICE, videos: false };
    const jobs = scan.games.map((g) => planGame(scan, g, asDir(dst), choice, false));
    let flushed = 0;
    const q = new CopyQueue({ onFlush: async (done) => void (flushed++, await flushJobs(done, DEFAULT_GAMELIST_OPTIONS)) });
    q.options = { ...fastOpts };
    q.add(jobs);
    await q.start();

    expect(jobs.map((j) => j.status + ':' + (j.error ?? ''))).toEqual(['verified:', 'verified:']);
    expect((dst.get('Crash.bin') as MockFile).data.length).toBe(3_000_000);
    expect(dst.get('Crash.cue')).toBeTruthy();
    expect(dst.get('downloaded_images/Tekken & Co.png')).toBeTruthy();
    expect(dst.get('downloaded_videos')).toBeUndefined(); // vídeo desligado
    expect(flushed).toBe(1);

    const gl = parseGamelist(new TextDecoder().decode((dst.get('gamelist.xml') as MockFile).data)).entries;
    const paths = gl.map((e) => e.fields.path).sort();
    expect(paths).toEqual(['./Antigo.zip', './Crash.cue', './Tekken & Co.chd']);
    const tekken = gl.find((e) => e.fields.name === 'Tekken & Co')!;
    expect(tekken.fields.image).toBe('./downloaded_images/Tekken & Co.png');
    expect(tekken.fields.video).toBeUndefined();
    expect(dst.get('gamelist.xml.bak')).toBeTruthy();

    await compareWithTarget(scan, asDir(dst));
    expect(scan.games.every((g) => g.target === 'yes')).toBe(true);

    // segunda rodada: tudo é pulado
    const again = scan.games.map((g) => planGame(scan, g, asDir(dst), choice, false));
    const q2 = new CopyQueue();
    q2.options = { ...fastOpts };
    q2.add(again);
    await q2.start();
    expect(again.every((j) => j.status === 'skipped')).toBe(true);
  });

  it('dry-run não grava nada', async () => {
    const src = source();
    const dst = new MockDir('psx');
    const scan = await scanSystem(asDir(src), 'psx');
    const jobs = scan.games.map((g) => planGame(scan, g, asDir(dst), DEFAULT_MEDIA_CHOICE, false));
    let xml = new Map<string, string>();
    const q = new CopyQueue({ onFlush: async (done) => void (xml = await flushJobs(done, { ...DEFAULT_GAMELIST_OPTIONS, dryRun: true })) });
    q.options = { ...fastOpts, dryRun: true };
    q.add(jobs);
    await q.start();
    expect(jobs.every((j) => j.status === 'simulated')).toBe(true);
    expect(dst.children.size).toBe(0);
    expect(xml.get('psx')).toContain('<path>./Tekken &amp; Co.chd</path>');
  });

  it('pausa sozinha quando o próximo jogo não cabe no cartão e recheca ao retomar', async () => {
    const src = source();
    const dst = new MockDir('psx');
    const scan = await scanSystem(asDir(src), 'psx');
    const jobs = scan.games.map((g) => planGame(scan, g, asDir(dst), DEFAULT_MEDIA_CHOICE, false));
    let free = 0; // cartão "cheio"
    let checks = 0;
    const q = new CopyQueue({
      beforeJob: async (job) => (checks++, job.totalBytes > free ? `não cabe: ${job.label}` : null),
    });
    q.options = { ...fastOpts };
    q.add(jobs);
    const run = q.start();
    await new Promise((r) => setTimeout(r, 10));
    expect(q.state).toBe('paused');
    expect(jobs.every((j) => j.status === 'pending')).toBe(true);
    expect(dst.children.size).toBe(0);
    free = 1e12; // liberou espaço
    q.resume();
    await run;
    expect(jobs.every((j) => j.status === 'verified')).toBe(true);
    expect(checks).toBeGreaterThan(jobs.length);
  });

  it('pausa, retoma e cancela', async () => {
    const src = source();
    const dst = new MockDir('psx');
    const scan = await scanSystem(asDir(src), 'psx');
    const jobs = scan.games.map((g) => planGame(scan, g, asDir(dst), DEFAULT_MEDIA_CHOICE, false));
    const q = new CopyQueue();
    q.options = { ...fastOpts, chunkMB: 0.0625, delayFileMs: 20 };
    q.add(jobs);
    const run = q.start();
    await new Promise((r) => setTimeout(r, 5));
    q.pause();
    expect(q.state).toBe('paused');
    const before = jobs[0].bytesDone;
    await new Promise((r) => setTimeout(r, 40));
    expect(jobs[0].bytesDone).toBe(before);
    q.resume();
    await new Promise((r) => setTimeout(r, 5));
    q.cancel();
    await run;
    expect(q.state).toBe('idle');
    expect(jobs.some((j) => j.status === 'cancelled' || j.status === 'pending')).toBe(true);
    // nenhum arquivo parcial: o que existe tem tamanho completo
    const bin = dst.get('Crash.bin') as MockFile | undefined;
    if (bin) expect([0, 3_000_000]).toContain(bin.data.length);
  });

  it('modo mover apaga da origem e recriar gamelist usa o que existe no destino', async () => {
    const src = source();
    const dst = new MockDir('psx');
    const scan = await scanSystem(asDir(src), 'psx');
    const tekken = scan.games.find((g) => g.rel.startsWith('Tekken'))!;
    const q = new CopyQueue();
    q.options = { ...fastOpts };
    q.add([planGame(scan, tekken, asDir(dst), DEFAULT_MEDIA_CHOICE, true)]);
    await q.start();
    expect(src.get('Tekken & Co.chd')).toBeUndefined();
    expect(dst.get('Tekken & Co.chd')).toBeTruthy();

    // destino sem gamelist: recriar a partir dos arquivos + metadados da origem
    const r = await regenerateDestination(asDir(dst), 'psx', scan, DEFAULT_GAMELIST_OPTIONS);
    expect(r.total).toBe(1);
    expect(r.xml).toContain('<name>Tekken &amp; Co</name>');
    expect(r.xml).toContain('<video>./downloaded_videos/Tekken &amp; Co.mp4</video>');
  });
});
