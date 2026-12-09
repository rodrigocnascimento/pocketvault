import { describe, expect, it } from 'vitest';
import { buildGames, parseDescriptor } from '../src/scan/build';

const f = (rel: string, size = 10) => ({ rel, size });

describe('buildGames', () => {
  it('agrupa .cue/.bin, .m3u e mídia; ignora arquivos de sistema', () => {
    const files = [
      f('Crash (USA).cue', 1),
      f('Crash (USA) (Track 1).bin', 100),
      f('Crash (USA) (Track 2).bin', 50),
      f('FF7.m3u', 1),
      f('.multidisc/FF7 (Disc 1).chd', 500),
      f('.multidisc/FF7 (Disc 2).chd', 500),
      f('Tekken 3.chd', 300),
      f('gamelist.xml', 1),
      f('Thumbs.db', 1),
      f('Tekken 3.srm', 128),
      f('Tekken 3.state1', 2000),
      f('Tekken 3.state.auto', 2000),
      f('downloaded_images/Tekken 3.png', 7),
      f('downloaded_videos/Tekken 3.mp4', 70),
      f('images/Crash (USA)-image.png', 5),
      f('images/Crash (USA)-marquee.png', 3),
      f('DOOM/doom.exe', 40),
      f('DOOM/doom.wad', 60),
    ];
    const descriptors = new Map([
      ['Crash (USA).cue', 'FILE "Crash (USA) (Track 1).bin" BINARY\n  TRACK 01 MODE2/2352\nFILE "Crash (USA) (Track 2).bin" BINARY'],
      ['FF7.m3u', '.multidisc/FF7 (Disc 1).chd\r\n.multidisc/FF7 (Disc 2).chd\r\n'],
    ]);
    const gl = `<gameList><game><path>./Tekken 3.chd</path><name>Tekken 3</name><desc>Luta</desc></game></gameList>`;
    const { games } = buildGames({ system: 'psx', files, dirs: ['.multidisc', 'downloaded_images', 'downloaded_videos', 'images', 'DOOM'], gamelistXml: gl, descriptors });
    const byRel = Object.fromEntries(games.map((g) => [g.rel, g]));
    expect(Object.keys(byRel).sort()).toEqual(['Crash (USA).cue', 'DOOM', 'FF7.m3u', 'Tekken 3.chd']);
    expect(byRel['Crash (USA).cue'].romSize).toBe(151);
    expect(byRel['Crash (USA).cue'].media).toEqual({ image: 'images/Crash (USA)-image.png', marquee: 'images/Crash (USA)-marquee.png' });
    expect(byRel['FF7.m3u'].romFiles).toHaveLength(3);
    expect(byRel['Tekken 3.chd'].media).toEqual({ image: 'downloaded_images/Tekken 3.png', video: 'downloaded_videos/Tekken 3.mp4' });
    expect(byRel['Tekken 3.chd'].meta?.fields.desc).toBe('Luta');
    expect(byRel['DOOM'].kind).toBe('folder');
    expect(byRel['DOOM'].romSize).toBe(100);
    expect(byRel['Crash (USA).cue'].name).toBe('Crash');
  });

  it('usa mídia do gamelist quando existe e conta órfãs', () => {
    const gl = `<gameList>
      <game><path>./a.zip</path><name>Jogo A</name><image>./media/covers/capa-a.jpg</image></game>
      <game><path>./sumiu.zip</path><name>Sumiu</name></game></gameList>`;
    const r = buildGames({ system: 'snes', files: [f('a.zip'), f('media/covers/capa-a.jpg', 3)], dirs: ['media', 'media/covers'], gamelistXml: gl, descriptors: new Map() });
    expect(r.games[0].media.image).toBe('media/covers/capa-a.jpg');
    expect(r.games[0].name).toBe('Jogo A');
    expect(r.orphanEntries).toBe(1);
  });

  it('parseia .gdi', () => {
    expect(parseDescriptor('gdi', '3\n1 0 4 2352 track01.bin 0\n2 600 0 2352 "track 02.raw" 0\n')).toEqual(['track01.bin', 'track 02.raw']);
  });
});

describe('subpastas', () => {
  it('trata pastas de categoria como jogos individuais e ignora dados de emulador', () => {
    const files = [
      f('Sonic (USA).zip'),
      f('# PT-BR #/Alex Kidd (BR).zip'),
      f('# PT-BR #/Golden Axe (BR).zip'),
      f('# PT-BR #/Streets of Rage (BR).zip'),
      f('capcom/1942.zip'),
      f('capcom/1943.zip'),
      f('capcom/sf2.zip'),
      f('capcom/boxart/1942.png'),
      f('capcom/fbneo/x.fs'),
      f('carts/notes.txt'),
      f('carts/[Action]/a.p8.png'),
      f('carts/[Action]/b.p8.png'),
      f('carts/[Action]/c.p8.png'),
      f('Duke3D/DUKE3D.EXE'),
      f('Duke3D/DUKE3D.GRP'),
      f('fbneo/sonicwi2.fs'),
    ];
    const dirs = ['# PT-BR #', 'capcom', 'capcom/boxart', 'capcom/fbneo', 'carts', 'carts/[Action]', 'Duke3D', 'fbneo'];
    const { games } = buildGames({ system: 'x', files, dirs, gamelistXml: null, descriptors: new Map() });
    const rels = games.map((g) => g.rel).sort();
    expect(rels).toEqual([
      '# PT-BR #/Alex Kidd (BR).zip',
      '# PT-BR #/Golden Axe (BR).zip',
      '# PT-BR #/Streets of Rage (BR).zip',
      'capcom/1942.zip',
      'capcom/1943.zip',
      'capcom/sf2.zip',
      'carts/[Action]/a.p8.png',
      'carts/[Action]/b.p8.png',
      'carts/[Action]/c.p8.png',
      'Duke3D',
      'Sonic (USA).zip',
    ].sort());
    expect(games.find((g) => g.rel === 'capcom/1942.zip')!.media.image).toBe('capcom/boxart/1942.png');
    expect(games.find((g) => g.rel === 'Duke3D')!.kind).toBe('folder');
  });
});
