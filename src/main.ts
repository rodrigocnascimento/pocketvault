import './styles.css';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { ask } from '@tauri-apps/plugin-dialog';
import { setBackend } from './fs/access';
import { tauriBackend } from './fs/tauriBackend';
import { App } from './ui/app';
import { h } from './ui/dom';
import { foldersBar } from './ui/foldersBar';
import { stepSelect } from './ui/stepSelect';
import { stepQueue } from './ui/stepQueue';
import { logDock } from './ui/logDock';
import { openHelp } from './ui/help';
import { openChangelog } from './ui/changelog';
import { checkForUpdate } from './update';
import { fmtBytes } from './util/format';

setBackend(tauriBackend);

const app = new App();
const select = stepSelect(app);
const bar = foldersBar(app, () => select.open());
select.setTop(bar.el);
const panels = {
  1: h('section', { class: 'step step-library' }, select.el),
  2: stepQueue(app),
} as const;

const tabs = h('nav', { class: 'stepper' });
const mainEl = h('main', null, ...Object.values(panels));
const status = h('div', { class: 'status muted' });

function renderTabs() {
  tabs.replaceChildren(
    ...([
      [1, '1. Pastas e jogos'],
      [2, '2. Fila & gamelist.xml'],
    ] as const).map(([n, label]) => {
      const pending = app.queue.jobs.filter((j) => j.status === 'pending' || j.status === 'copying').length;
      const selected = app.totalSelected();
      const badge = n === 2 && pending ? h('span', { class: 'tab-badge' }, String(pending)) : n === 1 && selected ? h('span', { class: 'tab-badge sel' }, String(selected)) : '';
      const disabled = false;
      return h('button', { class: `step-tab${app.step === n ? ' on' : ''}${app.step > n ? ' done' : ''}`, disabled, onclick: () => app.goto(n) }, label, badge);
    }),
  );
  for (const [n, el] of Object.entries(panels)) el.hidden = Number(n) !== app.step;
  mainEl.className = `on-step-${app.step}`;
}

function renderStatus() {
  const s = app.queue.stats();
  status.textContent = [
    app.base ? `Base: ${app.displayName('base')}` : 'Base: —',
    app.target ? `Alvo: ${app.displayName('target')}` : 'Alvo: —',
    app.queue.state === 'running' ? `Copiando ${s.doneJobs}/${s.totalJobs} · ${s.speed ? fmtBytes(s.speed) + '/s' : ''}` : '',
    app.queue.state === 'paused' ? 'Fila pausada' : '',
    app.settings.queue.dryRun ? 'DRY-RUN' : '',
    app.settings.move ? 'MODO MOVER' : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
}

// Número da versão: abre as novidades (CHANGELOG) e o botão de procurar atualização
const verBtn = h('button', { class: 'brand-ver', title: 'Novidades e atualizações', onclick: () => void openChangelog() }, `v${__APP_VERSION__}`);

document.getElementById('app')!.append(
  h('header', { class: 'top' }, h('div', { class: 'brand', title: `PocketVault v${__APP_VERSION__}` }, h('img', { class: 'brand-icon', src: '/pocketvault-icon.png', alt: '' }), h('img', { class: 'brand-name', src: '/pocketvault-name.svg', alt: 'PocketVault' }), verBtn), tabs, status, h('button', { class: 'ghost small help-btn', title: 'Como usar o PocketVault', onclick: () => void openHelp() }, '? Ajuda')),
  mainEl,
  logDock(app),
);

app.on('step', renderTabs);
app.on('jobs', renderTabs);
app.on('selection', renderTabs);
app.on('folders', renderTabs);
app.on('queueState', () => (renderTabs(), renderStatus()));
app.on('stats', renderStatus);
app.on('folders', renderStatus);
app.on('settings', renderStatus);
renderTabs();
renderStatus();

// Evita fechar a janela no meio de uma cópia
void getCurrentWindow().onCloseRequested(async (e) => {
  if (app.queue.state !== 'running' && app.queue.state !== 'paused') return;
  const ok = await ask('Há uma cópia em andamento. Fechar agora cancela o arquivo atual (o que já foi verificado fica no cartão). Fechar mesmo assim?', {
    title: 'PocketVault',
    kind: 'warning',
  });
  if (!ok) e.preventDefault();
});

// Toda abertura procura uma versão nova (em silêncio se não houver ou se estiver sem internet)
void (async () => {
  const res = await checkForUpdate();
  if (res.kind !== 'available') return;
  const { version } = res.update;
  void res.update.close();
  verBtn.classList.add('has-update');
  verBtn.textContent = `v${__APP_VERSION__} · nova ${version}`;
  verBtn.title = `PocketVault ${version} disponível: clique para ver as novidades e instalar`;
  const ok = await ask(`O PocketVault ${version} está disponível (você está na ${__APP_VERSION__}). Ver as novidades e instalar agora?`, {
    title: 'PocketVault',
    kind: 'info',
    okLabel: 'Ver e instalar',
    cancelLabel: 'Depois',
  });
  if (ok) await openChangelog(true);
})();
