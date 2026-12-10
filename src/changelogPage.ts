// Página de novidades (changelog.html): o CHANGELOG.md inteiro + caixa de atualização no topo.

import './styles.css';
import { marked } from 'marked';
import { listen } from '@tauri-apps/api/event';
import { ask } from '@tauri-apps/plugin-dialog';
import type { Update } from '@tauri-apps/plugin-updater';
import changelog from '../CHANGELOG.md?raw';
import { checkForUpdate, installUpdate } from './update';
import { fmtBytes } from './util/format';

const md = (s: string) => marked.parse(s, { async: false }) as string;

// o "# Changelog" vira o cabeçalho da página
const body = changelog.replace(/^# .*\r?\n/, '');

const root = document.getElementById('changelog')!;
const header = document.createElement('header');
header.className = 'top';
header.innerHTML = `<div class="brand"><img class="brand-icon" src="/pocketvault-icon.png" alt="" /><span class="help-title">Novidades</span><span class="brand-ver">v${__APP_VERSION__}</span></div>`;

const box = document.createElement('section');
box.className = 'update-box';
const article = document.createElement('article');
article.className = 'help-body changelog-body';
article.innerHTML = `<h1>Changelog</h1>${md(body)}`;
article.prepend(box);
const main = document.createElement('main');
main.className = 'help-main';
main.append(article);
root.append(header, main);

let busy = false;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const e = document.createElement(tag);
  e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function checkButton(label = 'Verificar novas atualizações') {
  const b = el('button', 'primary', label);
  b.onclick = () => void runCheck(false);
  return b;
}

function idle(message?: string, tone: '' | 'ok' | 'err' = '') {
  const line = el('p', `update-msg ${tone}`, message ?? `Você está na versão ${__APP_VERSION__}.`);
  box.replaceChildren(line, checkButton());
}

async function runCheck(autoInstall: boolean) {
  if (busy) return;
  busy = true;
  box.replaceChildren(el('p', 'update-msg', 'Procurando uma versão nova…'));
  const res = await checkForUpdate();
  busy = false;
  if (res.kind === 'none') return idle(`Você já está na versão mais recente (${__APP_VERSION__}).`, 'ok');
  if (res.kind === 'error') return idle(`Não foi possível verificar agora: ${res.message}`, 'err');
  showAvailable(res.update);
  if (autoInstall) void install(res.update, false);
}

function showAvailable(update: Update) {
  const title = el('p', 'update-msg new', `Nova versão disponível: ${update.version} (você está na ${update.currentVersion}).`);
  const notes = el('div', 'update-notes');
  if (update.body) notes.innerHTML = md(update.body);
  const btn = el('button', 'primary', `Baixar e instalar a ${update.version}`);
  btn.onclick = () => void install(update, true);
  box.replaceChildren(title, ...(update.body ? [notes] : []), el('div', 'update-actions'));
  box.querySelector('.update-actions')!.append(btn, checkButton('Verificar de novo'));
}

async function install(update: Update, confirm: boolean) {
  if (busy) return;
  if (confirm) {
    const ok = await ask(
      `Instalar o PocketVault ${update.version}? O app fecha durante a instalação e abre de novo sozinho. Se houver uma cópia em andamento, ela é interrompida (o que já foi verificado fica no cartão).`,
      { title: 'PocketVault', kind: 'info', okLabel: 'Instalar', cancelLabel: 'Agora não' },
    );
    if (!ok) return;
  }
  busy = true;
  const msg = el('p', 'update-msg', `Baixando a versão ${update.version}…`);
  const bar = el('div', 'update-bar');
  const fill = el('div', 'update-bar-fill');
  bar.append(fill);
  box.replaceChildren(msg, bar);
  try {
    await installUpdate(update, (f, done) => {
      if (f == null) msg.textContent = `Baixando a versão ${update.version}… ${fmtBytes(done)}`;
      else {
        fill.style.width = `${Math.round(f * 100)}%`;
        msg.textContent = f >= 1 ? 'Instalando… o PocketVault vai fechar e abrir de novo.' : `Baixando a versão ${update.version}… ${Math.round(f * 100)}%`;
      }
    });
    msg.textContent = 'Instalando… o PocketVault vai fechar e abrir de novo.';
  } catch (e) {
    busy = false;
    idle(`A atualização falhou: ${String((e as Error)?.message ?? e)}`, 'err');
  }
}

void listen('changelog:install', () => void runCheck(true));

if (location.hash === '#instalar') void runCheck(true);
else idle();
