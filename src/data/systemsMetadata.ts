// Nomes amigáveis e tipo de ícone das pastas de sistema do EmulationStation / ArkOS (EASYROMS).
// Pastas desconhecidas usam o próprio nome da pasta e o ícone genérico.

export type IconType =
  | 'all'
  | 'controller'
  | 'handheld-vertical'
  | 'handheld-wide'
  | 'dual-screen'
  | 'cartridge'
  | 'disc'
  | 'arcade'
  | 'computer'
  | 'fantasy'
  | 'folder';

export interface SystemMeta {
  displayName: string;
  iconType: IconType;
}

const M = (displayName: string, iconType: IconType): SystemMeta => ({ displayName, iconType });

export const SYSTEMS: Record<string, SystemMeta> = {
  // Sony
  psx: M('PlayStation', 'disc'),
  ps1: M('PlayStation', 'disc'),
  psp: M('PSP', 'handheld-wide'),
  pspminis: M('PSP Minis', 'handheld-wide'),
  // Nintendo
  nes: M('NES', 'controller'),
  famicom: M('Famicom', 'controller'),
  fds: M('Famicom Disk System', 'disc'),
  'nes-hacks': M('NES Hacks', 'controller'),
  snes: M('Super Nintendo', 'controller'),
  sfc: M('Super Famicom', 'controller'),
  'snes-hacks': M('SNES Hacks', 'controller'),
  satellaview: M('Satellaview', 'cartridge'),
  sufami: M('Sufami Turbo', 'cartridge'),
  n64: M('Nintendo 64', 'cartridge'),
  n64dd: M('Nintendo 64DD', 'disc'),
  gb: M('Game Boy', 'handheld-vertical'),
  gbc: M('Game Boy Color', 'handheld-vertical'),
  gba: M('Game Boy Advance', 'handheld-wide'),
  'gba-hacks': M('GBA Hacks', 'handheld-wide'),
  'gb-hacks': M('Game Boy Hacks', 'handheld-vertical'),
  'gbc-hacks': M('GBC Hacks', 'handheld-vertical'),
  nds: M('Nintendo DS', 'dual-screen'),
  virtualboy: M('Virtual Boy', 'handheld-wide'),
  pokemini: M('Pokémon Mini', 'handheld-vertical'),
  gameandwatch: M('Game & Watch', 'handheld-wide'),
  gw: M('Game & Watch', 'handheld-wide'),
  // Sega
  megadrive: M('Mega Drive', 'controller'),
  genesis: M('Genesis', 'controller'),
  'megadrive-japan': M('Mega Drive (Japão)', 'controller'),
  mastersystem: M('Master System', 'controller'),
  'sg-1000': M('SG-1000', 'cartridge'),
  sg1000: M('SG-1000', 'cartridge'),
  gamegear: M('Game Gear', 'handheld-wide'),
  segacd: M('Sega CD', 'disc'),
  megacd: M('Mega CD', 'disc'),
  sega32x: M('Sega 32X', 'cartridge'),
  saturn: M('Saturn', 'disc'),
  dreamcast: M('Dreamcast', 'disc'),
  naomi: M('NAOMI', 'arcade'),
  atomiswave: M('Atomiswave', 'arcade'),
  // NEC
  pcengine: M('PC Engine', 'controller'),
  pcenginecd: M('PC Engine CD', 'disc'),
  tg16: M('TurboGrafx-16', 'controller'),
  tgcd: M('TurboGrafx-CD', 'disc'),
  supergrafx: M('SuperGrafx', 'controller'),
  pcfx: M('PC-FX', 'disc'),
  pc98: M('PC-98', 'computer'),
  // SNK
  neogeo: M('Neo Geo', 'arcade'),
  neogeocd: M('Neo Geo CD', 'disc'),
  ngp: M('Neo Geo Pocket', 'handheld-wide'),
  ngpc: M('Neo Geo Pocket Color', 'handheld-wide'),
  // Arcade
  arcade: M('Arcade', 'arcade'),
  mame: M('MAME', 'arcade'),
  mame2000: M('MAME 2000', 'arcade'),
  mame2003: M('MAME 2003', 'arcade'),
  'mame2003-plus': M('MAME 2003 Plus', 'arcade'),
  mame2010: M('MAME 2010', 'arcade'),
  fba: M('FinalBurn Alpha', 'arcade'),
  fbneo: M('FinalBurn Neo', 'arcade'),
  cps1: M('CPS-1', 'arcade'),
  cps2: M('CPS-2', 'arcade'),
  cps3: M('CPS-3', 'arcade'),
  daphne: M('Daphne', 'arcade'),
  // Atari
  atari2600: M('Atari 2600', 'cartridge'),
  atari5200: M('Atari 5200', 'cartridge'),
  atari7800: M('Atari 7800', 'cartridge'),
  atari800: M('Atari 800', 'computer'),
  atarilynx: M('Atari Lynx', 'handheld-wide'),
  lynx: M('Atari Lynx', 'handheld-wide'),
  atarist: M('Atari ST', 'computer'),
  atarijaguar: M('Atari Jaguar', 'cartridge'),
  jaguar: M('Atari Jaguar', 'cartridge'),
  // Outros consoles
  '3do': M('3DO', 'disc'),
  coleco: M('ColecoVision', 'cartridge'),
  colecovision: M('ColecoVision', 'cartridge'),
  intellivision: M('Intellivision', 'cartridge'),
  vectrex: M('Vectrex', 'cartridge'),
  odyssey: M('Odyssey²', 'cartridge'),
  odyssey2: M('Odyssey²', 'cartridge'),
  videopac: M('Videopac', 'cartridge'),
  channelf: M('Channel F', 'cartridge'),
  wonderswan: M('WonderSwan', 'handheld-wide'),
  wonderswancolor: M('WonderSwan Color', 'handheld-wide'),
  supervision: M('Supervision', 'handheld-vertical'),
  arduboy: M('Arduboy', 'handheld-wide'),
  // Computadores
  amiga: M('Amiga', 'computer'),
  amigacd32: M('Amiga CD32', 'disc'),
  amstradcpc: M('Amstrad CPC', 'computer'),
  c64: M('Commodore 64', 'computer'),
  c128: M('Commodore 128', 'computer'),
  vic20: M('VIC-20', 'computer'),
  dos: M('DOS', 'computer'),
  pc: M('PC', 'computer'),
  msx: M('MSX', 'computer'),
  msx2: M('MSX2', 'computer'),
  x68000: M('X68000', 'computer'),
  x1: M('Sharp X1', 'computer'),
  zxspectrum: M('ZX Spectrum', 'computer'),
  zx81: M('ZX81', 'computer'),
  bbcmicro: M('BBC Micro', 'computer'),
  apple2: M('Apple II', 'computer'),
  scummvm: M('ScummVM', 'computer'),
  palm: M('Palm OS', 'handheld-vertical'),
  j2me: M('Java (J2ME)', 'handheld-vertical'),
  // Fantasy consoles e engines
  'pico-8': M('Pico-8', 'fantasy'),
  pico8: M('Pico-8', 'fantasy'),
  'tic-80': M('TIC-80', 'fantasy'),
  tic80: M('TIC-80', 'fantasy'),
  wasm4: M('WASM-4', 'fantasy'),
  lowresnx: M('LowRes NX', 'fantasy'),
  uzebox: M('Uzebox', 'fantasy'),
  love2d: M('LÖVE', 'fantasy'),
  easyrpg: M('EasyRPG', 'fantasy'),
  openbor: M('OpenBOR', 'fantasy'),
  solarus: M('Solarus', 'fantasy'),
  ports: M('Ports', 'computer'),
  doom: M('Doom', 'computer'),
  quake: M('Quake', 'computer'),
  cavestory: M('Cave Story', 'fantasy'),
  mv: M('Movies', 'folder'),
  // Mais pastas do ArkOS / EASYROMS
  advision: M('Adventure Vision', 'handheld-wide'),
  astrocde: M('Bally Astrocade', 'cartridge'),
  atarixegs: M('Atari XEGS', 'computer'),
  c16: M('Commodore 16', 'computer'),
  coco3: M('TRS-80 CoCo 3', 'computer'),
  dragon32: M('Dragon 32', 'computer'),
  enterprise: M('Enterprise', 'computer'),
  gx4000: M('Amstrad GX4000', 'cartridge'),
  megaduck: M('Mega Duck', 'handheld-vertical'),
  msumd: M('Mega Drive MSU-MD', 'disc'),
  movies: M('Filmes', 'folder'),
  onscripter: M('ONScripter', 'fantasy'),
  pico: M('Sega Pico', 'cartridge'),
  piece: M('P/ECE', 'handheld-wide'),
  pokemonmini: M('Pokémon Mini', 'handheld-vertical'),
  puzzlescript: M('PuzzleScript', 'fantasy'),
  scv: M('Super Cassette Vision', 'cartridge'),
  sgb: M('Super Game Boy', 'handheld-vertical'),
  snesmsu1: M('SNES MSU-1', 'controller'),
  thomson: M('Thomson MO/TO', 'computer'),
  ti99: M('TI-99/4A', 'computer'),
  turbografx: M('TurboGrafx-16', 'controller'),
  turbografxcd: M('TurboGrafx-CD', 'disc'),
  tvc: M('Videoton TVC', 'computer'),
  vircon32: M('Vircon32', 'fantasy'),
  vmac: M('Macintosh', 'computer'),
  vmu: M('Dreamcast VMU', 'handheld-vertical'),
  wolf: M('Wolfenstein 3D', 'computer'),
  whdload: M('Amiga WHDLoad', 'computer'),
  whdsaves: M('Saves WHDLoad', 'folder'),
  bgmusic: M('Música de fundo', 'folder'),
  launchimages: M('Telas de abertura', 'folder'),
  videos: M('Vídeos', 'folder'),
  // Pastas de apoio
  bios: M('BIOS', 'folder'),
  themes: M('Temas', 'folder'),
  saves: M('Saves', 'folder'),
  screenshots: M('Screenshots', 'folder'),
};

/** Ordem de destaque na barra lateral (os mais usados primeiro); o resto vem depois, pelo tamanho da pasta. */
export const POPULAR = [
  'psx', 'snes', 'gba', 'n64', 'megadrive', 'arcade', 'psp', 'nds', 'nes', 'dreamcast', 'pico-8', 'gbc', 'atari2600', 'mastersystem',
  'gb', 'genesis', 'neogeo', 'mame', 'mame2003', 'cps1', 'cps2', 'cps3', 'fbneo', 'gamegear', 'saturn', 'segacd', 'pcengine', 'sfc', 'famicom', 'dos', 'scummvm', 'ports',
];

/** Metadados da pasta; desconhecida → nome da própria pasta e ícone genérico. */
export function systemMeta(folder: string): SystemMeta {
  return SYSTEMS[folder.toLowerCase()] ?? { displayName: folder, iconType: 'folder' };
}

/** "PlayStation (psx)"; quando o nome é o próprio slug, só o nome. */
export function systemLabel(folder: string): { name: string; slug: string | null } {
  const m = systemMeta(folder);
  const same = m.displayName.toLowerCase().replace(/[^a-z0-9]/g, '') === folder.toLowerCase().replace(/[^a-z0-9]/g, '');
  return { name: m.displayName, slug: same ? null : folder };
}
