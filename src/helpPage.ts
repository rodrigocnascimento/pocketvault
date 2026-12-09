// Página de ajuda: seis abas (mesmo estilo das abas do app), uma seção do README em cada.

import './styles.css';
import { marked } from 'marked';
import readme from '../README.md?raw';

const SECTIONS = [
  { id: 'primeiro-uso', tab: '1. Primeiro uso', title: 'Primeiro uso, passo a passo' },
  { id: 'como-funciona', tab: '2. Como funciona', title: 'Como funciona' },
  { id: 'comandos', tab: '3. Comandos', title: 'Comandos (Mais ações)' },
  { id: 'ritmo', tab: '4. Ritmo e segurança', title: 'Ritmo e segurança (opções da fila)' },
  { id: 'gamelist', tab: '5. gamelist.xml', title: 'gamelist.xml e gamelist.db' },
  { id: 'varios-arquivos', tab: '6. Jogos com vários arquivos', title: 'Jogos com vários arquivos' },
];

/** Corpo do "## título" até o próximo "## " (sem o próprio título, que vira o cabeçalho da página). */
function section(md: string, title: string): string {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim() === `## ${title}`);
  if (start < 0) return '';
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n');
}

const html = new Map(SECTIONS.map((s) => [s.id, marked.parse(section(readme, s.title), { async: false }) as string]));

const tabs = document.createElement('nav');
tabs.className = 'stepper';
const article = document.createElement('article');
article.className = 'help-body';
const main = document.createElement('main');
main.className = 'help-main';
main.append(article);

const header = document.createElement('header');
header.className = 'top';
header.innerHTML = `<div class="brand"><img class="brand-icon" src="/pocketvault-icon.png" alt="" /><span class="help-title">Ajuda</span></div>`;
header.append(tabs);
document.getElementById('help')!.append(header, main);

function show(id: string) {
  const cur = SECTIONS.find((s) => s.id === id) ?? SECTIONS[0];
  tabs.replaceChildren(
    ...SECTIONS.map((s) => {
      const b = document.createElement('button');
      b.className = `step-tab${s.id === cur.id ? ' on' : ''}`;
      b.textContent = s.tab;
      b.onclick = () => (location.hash = s.id);
      return b;
    }),
  );
  article.innerHTML = `<h1>${cur.title}</h1>${html.get(cur.id) ?? ''}`;
  main.scrollTop = 0;
}

window.addEventListener('hashchange', () => show(location.hash.slice(1)));
show(location.hash.slice(1));
