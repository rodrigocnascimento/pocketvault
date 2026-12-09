import './styles.css';
import { App } from './ui/app';
import { h } from './ui/dom';
import { foldersBar } from './ui/foldersBar';
import { stepSelect } from './ui/stepSelect';
import { stepQueue } from './ui/stepQueue';
import { fmtBytes } from './util/format';

const app = new App();
const select = stepSelect(app);
const bar = foldersBar(app, () => select.open());
const panels = {
  1: h('section', { class: 'step step-library' }, bar.el, select.el),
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

document.getElementById('app')!.append(
  h('header', { class: 'top' }, h('div', { class: 'brand', title: `PocketVault v${__APP_VERSION__}` }, h('img', { class: 'brand-icon', src: '/pocketvault-icon.png', alt: '' }), h('img', { class: 'brand-name', src: '/pocketvault-name.svg', alt: 'PocketVault' }), h('span', { class: 'brand-ver' }, `v${__APP_VERSION__}`)), tabs, status),
  mainEl,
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

// Evita fechar a aba no meio de uma cópia
window.addEventListener('beforeunload', (e) => {
  if (app.queue.state === 'running' || app.queue.state === 'paused') {
    e.preventDefault();
    e.returnValue = '';
  }
});
