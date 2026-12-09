// Página de ajuda: mostra seções do README (mesmo texto do repositório, sempre em dia).

import './styles.css';
import { marked } from 'marked';
import readme from '../README.md?raw';

const SECTIONS = ['Primeiro uso, passo a passo', 'Como funciona', 'Jogos com vários arquivos'];

/** Pega o trecho "## título" até o próximo "## ". */
function section(md: string, title: string): string {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (start < 0) return '';
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start, end).join('\n');
}

const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

const parts = SECTIONS.map((t) => ({ t, md: section(readme, t) })).filter((p) => p.md);
const nav = parts.map((p) => `<a href="#${slug(p.t)}">${p.t}</a>`).join('');
const body = parts.map((p) => `<section id="${slug(p.t)}">${marked.parse(p.md, { async: false })}</section>`).join('');

document.getElementById('help')!.innerHTML = `
  <header class="help-head">
    <img src="/pocketvault-icon.png" alt="" />
    <h1>Ajuda</h1>
    <nav>${nav}</nav>
  </header>
  <article class="help-body">${body}</article>`;
