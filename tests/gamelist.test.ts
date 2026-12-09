import { describe, expect, it } from 'vitest';
import { escapeXml, normalizeGamePath, parseGamelist, serializeGamelist } from '../src/xml/gamelist';
import { cleanName } from '../src/util/format';

describe('gamelist.xml', () => {
  it('escapa caracteres XML', () => {
    expect(escapeXml(`Tom & Jerry <"'>`)).toBe('Tom &amp; Jerry &lt;&quot;&apos;&gt;');
  });

  it('parseia e serializa ida e volta, enxuto', () => {
    const xml = `<?xml version="1.0"?><gameList>
      <game id="1" source="ScreenScraper"><path>./Tom &amp; Jerry (USA).chd</path><name>Tom &amp; Jerry</name>
      <image>./downloaded_images/Tom &amp; Jerry (USA).png</image><crc32>ABC</crc32></game>
      <folder><path>./Hacks</path><name>Hacks</name></folder>
    </gameList>`;
    const { entries, warning } = parseGamelist(xml);
    expect(warning).toBeUndefined();
    expect(entries).toHaveLength(2);
    expect(entries[0].fields.name).toBe('Tom & Jerry');
    const out = serializeGamelist(entries);
    expect(out).toContain('<path>./Tom &amp; Jerry (USA).chd</path>');
    expect(out).not.toContain('crc32');
    expect(out).toContain('<folder>');
    expect(parseGamelist(out).entries[0].fields.image).toBe('./downloaded_images/Tom & Jerry (USA).png');
  });

  it('corrige & sem escape', () => {
    const r = parseGamelist('<gameList><game><path>./A & B.zip</path><name>A & B</name></game></gameList>');
    expect(r.entries[0].fields.name).toBe('A & B');
    expect(r.warning).toBeTruthy();
  });

  it('normaliza caminhos', () => {
    expect(normalizeGamePath('./x.chd')).toBe('x.chd');
    expect(normalizeGamePath('.\\sub\\x.chd')).toBe('sub/x.chd');
    expect(normalizeGamePath('/roms/psx/images/x.png', 'psx')).toBe('images/x.png');
    expect(normalizeGamePath('/storage/roms/snes/x.sfc')).toBe('x.sfc');
  });

  it('limpa nomes', () => {
    expect(cleanName('Super Mario World (USA) [!].sfc')).toBe('Super Mario World');
    expect(cleanName('final_fantasy_vii.chd')).toBe('final fantasy vii');
    expect(cleanName('(Prototype).zip')).toBe('(Prototype)');
  });
});
