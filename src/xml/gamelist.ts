// Parsing e serialização do gamelist.xml do EmulationStation.
// Módulo puro: só depende de DOMParser (disponível no navegador e no jsdom dos testes).

import { joinRel, cleanName } from '../util/format';

export type EntryTag = 'game' | 'folder';

export interface GamelistEntry {
  tag: EntryTag;
  /** campos simples na ordem original: path, name, desc, image... */
  fields: Record<string, string>;
  /** atributos do elemento (id, source...) */
  attrs: Record<string, string>;
}

/** Campos de mídia conhecidos (valores são caminhos de arquivo). */
export const MEDIA_FIELDS = [
  'image',
  'thumbnail',
  'marquee',
  'video',
  'fanart',
  'titleshot',
  'boxart',
  'boxback',
  'wheel',
  'cartridge',
  'mix',
  'map',
  'bezel',
  'manual',
] as const;
export type MediaField = (typeof MEDIA_FIELDS)[number];

export function isMediaField(f: string): f is MediaField {
  return (MEDIA_FIELDS as readonly string[]).includes(f);
}

/** Campos mantidos no gamelist "enxuto" (o resto — ids de scraper, crc, etc. — é descartado). */
export const LEAN_FIELDS = [
  'path',
  'name',
  'sortname',
  'desc',
  ...MEDIA_FIELDS,
  'rating',
  'releasedate',
  'developer',
  'publisher',
  'genre',
  'players',
  'favorite',
  'hidden',
  'kidgame',
  'playcount',
  'lastplayed',
] as const;

export interface ParseResult {
  entries: GamelistEntry[];
  /** aviso quando o XML precisou ser corrigido ou falhou */
  warning?: string;
}

function parseDoc(xml: string): Document | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  return doc;
}

/** Corrige problemas comuns de gamelists gerados por scrapers: & solto e caracteres de controle. */
function sanitize(xml: string): string {
  return xml
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

export function parseGamelist(xml: string): ParseResult {
  const text = xml.replace(/^﻿/, '');
  let warning: string | undefined;
  let doc = parseDoc(text);
  if (!doc) {
    doc = parseDoc(sanitize(text));
    if (!doc) return { entries: [], warning: 'gamelist.xml inválido — não foi possível ler. As ROMs serão listadas sem metadados.' };
    warning = 'gamelist.xml tinha caracteres inválidos (ex.: "&" sem escape) e foi corrigido na leitura.';
  }
  const entries: GamelistEntry[] = [];
  const root = doc.documentElement;
  for (const el of Array.from(root.children)) {
    const tag = el.tagName.toLowerCase();
    if (tag !== 'game' && tag !== 'folder') continue;
    const fields: Record<string, string> = {};
    for (const child of Array.from(el.children)) {
      if (child.children.length) continue; // ignora estruturas aninhadas (raras)
      const v = child.textContent ?? '';
      if (v.trim() !== '') fields[child.tagName] = v.trim();
    }
    const attrs: Record<string, string> = {};
    for (const a of Array.from(el.attributes)) attrs[a.name] = a.value;
    if (fields.path) entries.push({ tag: tag as EntryTag, fields, attrs });
  }
  return { entries, warning };
}

const INVALID_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;

export function escapeXml(s: string): string {
  return s
    .replace(INVALID_XML_CHARS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Converte o caminho de um gamelist para caminho relativo à pasta do sistema, sem "./".
 * Aceita "./x.chd", "x.chd", ".\\x.chd", "/roms/psx/x.chd", "~/RetroPie/roms/psx/x.chd".
 */
export function normalizeGamePath(p: string, systemName?: string): string {
  let s = p.trim().replace(/\\/g, '/');
  if (s.startsWith('/') || s.startsWith('~') || /^[a-zA-Z]:\//.test(s)) {
    const lower = s.toLowerCase();
    const sys = systemName?.toLowerCase();
    let idx = -1;
    if (sys) {
      const marker = `/${sys}/`;
      idx = lower.lastIndexOf(marker);
      if (idx >= 0) return joinRel(s.slice(idx + marker.length));
    }
    const romsIdx = lower.lastIndexOf('/roms/');
    if (romsIdx >= 0) {
      const rest = s.slice(romsIdx + 6);
      const slash = rest.indexOf('/');
      return joinRel(slash >= 0 ? rest.slice(slash + 1) : rest);
    }
    return joinRel(s.slice(s.lastIndexOf('/') + 1));
  }
  return joinRel(s);
}

export function toEsPath(rel: string): string {
  return `./${rel}`;
}

export function basicEntry(rel: string, tag: EntryTag = 'game'): GamelistEntry {
  return { tag, fields: { path: toEsPath(rel), name: cleanName(rel.split('/').pop() ?? rel) }, attrs: {} };
}

export interface SerializeOptions {
  /** true = só LEAN_FIELDS (padrão); false = todos os campos simples */
  lean?: boolean;
}

export function serializeGamelist(entries: GamelistEntry[], opts: SerializeOptions = {}): string {
  const lean = opts.lean !== false;
  const allowed = new Set<string>(LEAN_FIELDS);
  const out: string[] = ['<?xml version="1.0" encoding="UTF-8"?>', '<gameList>'];
  for (const e of entries) {
    const attrs = lean
      ? ''
      : Object.entries(e.attrs)
          .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
          .join('');
    out.push(`\t<${e.tag}${attrs}>`);
    // path e name sempre primeiro
    const keys = ['path', 'name', ...Object.keys(e.fields).filter((k) => k !== 'path' && k !== 'name')];
    for (const k of keys) {
      const v = e.fields[k];
      if (v === undefined || v === '') continue;
      if (lean && !allowed.has(k)) continue;
      if (!/^[A-Za-z_][\w.-]*$/.test(k)) continue; // nome de tag inválido
      out.push(`\t\t<${k}>${escapeXml(v)}</${k}>`);
    }
    out.push(`\t</${e.tag}>`);
  }
  out.push('</gameList>', '');
  return out.join('\n');
}

/** Índice de entradas por caminho normalizado (case-insensitive como fallback). */
export function indexEntries(entries: GamelistEntry[], systemName?: string): Map<string, GamelistEntry> {
  const m = new Map<string, GamelistEntry>();
  for (const e of entries) {
    const rel = normalizeGamePath(e.fields.path, systemName);
    if (!m.has(rel)) m.set(rel, e);
    const low = rel.toLowerCase();
    if (!m.has(low)) m.set(low, e);
  }
  return m;
}
