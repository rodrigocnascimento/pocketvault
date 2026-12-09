// Etapa 3 — Fila de cópia sequencial + gamelist.xml.
// Topo: controles e progresso. Esquerda: jobs por jogo. Direita: abas Ritmo | gamelist.xml | Log.

import type { App } from './app';
import { h, setChildren, select, checkbox, numberInput, toast } from './dom';
import { VirtualList } from './virtualList';
import type { Job, JobStatus } from '../queue/types';
import { flushJobs } from '../gamelist/writer';
import { downloadText, fmtBytes, fmtDuration } from '../util/format';

const STATUS_LABEL: Record<JobStatus, string> = {
  pending: 'pendente',
  copying: 'copiando',
  verified: 'verificado',
  skipped: 'pulado',
  error: 'erro',
  cancelled: 'cancelado',
  simulated: 'simulado',
};

type JobFilter = 'all' | 'pending' | 'done' | 'error';
type Tab = 'opts' | 'gamelist' | 'log';

export function stepQueue(app: App): HTMLElement {
  let filter: JobFilter = 'all';
  let tab: Tab = 'opts';
  let previewSystem = '';
  let previewXml = '';

  const root = h('section', { class: 'step step-queue' });
  const controls = h('div', { class: 'q-controls' });
  const progress = h('div', { class: 'q-progress' });
  const jobHead = h('div', { class: 'jobs-head' });
  const tabsEl = h('div', { class: 'tabs2' });
  const optsPane = h('div', { class: 'pane' });
  const glPane = h('div', { class: 'pane' });
  const logBox = h('div', { class: 'log' });
  const logPane = h('div', { class: 'pane logpane' }, logBox);

  const list = new VirtualList<Job>({
    rowHeight: 46,
    className: 'joblist',
    renderRow: (j, _i, el) => {
      el.className = `vrow job st-${j.status}`;
      const pct = j.totalBytes ? (j.bytesDone / j.totalBytes) * 100 : j.status === 'pending' ? 0 : 100;
      el.innerHTML =
        `<span class="j-st"><span class="badge st-${j.status}">${STATUS_LABEL[j.status]}</span></span>` +
        `<span class="j-title"><span class="t1"></span><span class="t2"></span></span>` +
        `<span class="j-prog"><span class="bar thin"><span class="fill" style="width:${pct.toFixed(1)}%"></span></span><span class="small muted">${j.filesDone}/${j.files.length} arquivos</span></span>` +
        `<span class="j-size">${fmtBytes(j.totalBytes)}</span>`;
      (el.querySelector('.t1') as HTMLElement).textContent = j.label;
      const t2 = el.querySelector('.t2') as HTMLElement;
      t2.textContent = j.error ? `${j.system} · ${j.error}` : `${j.system}${j.move ? ' · mover' : ''}`;
      if (j.error) t2.classList.add('err');
      t2.title = j.error ?? '';
    },
  });

  root.append(
    h('div', { class: 'card q-top' }, controls, progress),
    h(
      'div',
      { class: 'q-body' },
      h('div', { class: 'card jobs' }, jobHead, list.el),
      h('aside', { class: 'card q-side' }, tabsEl, optsPane, glPane, logPane),
    ),
  );

  // ---------------------------------------------------------------- controles + progresso

  function renderControls() {
    const st = app.queue.state;
    const running = st === 'running';
    const paused = st === 'paused';
    const busy = running || paused || st === 'stopping';
    const pending = app.queue.jobs.some((j) => j.status === 'pending');
    const stateLabel = { idle: 'Parada', running: 'Copiando', paused: 'Pausada', stopping: 'Cancelando…', finished: 'Concluída' }[st];
    setChildren(
      controls,
      h('span', { class: `state st-${st}` }, h('i', { class: 'led' }), stateLabel),
      h('button', { class: 'primary big', disabled: busy || !pending, onclick: () => void app.startQueue().then((why) => why && toast(why, 'error')) }, app.settings.queue.dryRun ? '▶ Iniciar dry-run' : '▶ Iniciar cópia'),
      h('button', { disabled: !running, onclick: () => app.queue.pause() }, '⏸ Pausar'),
      h('button', { disabled: !paused, onclick: () => app.queue.resume() }, '⏵ Retomar'),
      h('button', { class: 'danger', disabled: !(running || paused), onclick: () => app.queue.cancel() }, '⏹ Cancelar'),
      h('span', { class: 'spacer' }),
      diskBadge(),
      app.settings.queue.dryRun ? h('span', { class: 'badge st-simulated' }, 'DRY-RUN: nada será gravado') : '',
      app.settings.move ? h('span', { class: 'badge err' }, 'MODO MOVER ligado') : '',
    );
  }

  function diskBadge() {
    const sp = app.space();
    if (!sp.known) return h('span', { class: 'badge err', title: 'Aba 1 → rodapé → Espaço' }, '⚠ Espaço do cartão desconhecido — cópia bloqueada');
    const need = app.queue.pendingBytes();
    const over = need > sp.usableBytes;
    return h(
      'span',
      { class: `badge ${over ? 'err' : ''}`, title: `Livre ${fmtBytes(sp.freeBytes)} · reserva ${fmtBytes(sp.reserveBytes)} · fila ${fmtBytes(need)}` },
      `💾 ${app.disk ? app.driveName(app.disk.root) : 'manual'} · ${fmtBytes(sp.usableBytes)} utilizáveis${over ? ` · faltam ${fmtBytes(need - sp.usableBytes)}` : ''}`,
    );
  }

  function renderProgress() {
    const s = app.queue.stats();
    const pct = s.totalBytes ? (s.doneBytes / s.totalBytes) * 100 : 0;
    setChildren(
      progress,
      h('div', { class: 'bar' }, h('div', { class: 'fill', style: `width:${pct.toFixed(1)}%` })),
      h(
        'div',
        { class: 'q-stats' },
        kv('Jogos', `${s.doneJobs.toLocaleString('pt-BR')} / ${s.totalJobs.toLocaleString('pt-BR')}`),
        kv('Dados', `${fmtBytes(s.doneBytes)} / ${fmtBytes(s.totalBytes)} (${pct.toFixed(1)}%)`),
        kv('Velocidade', s.speed ? `${fmtBytes(s.speed)}/s` : '—'),
        kv('Restante', app.queue.state === 'running' ? fmtDuration(s.etaMs) : '—'),
        s.errorJobs ? kv('Erros', String(s.errorJobs), 'err') : '',
      ),
      s.currentFile
        ? h(
            'div',
            { class: 'q-current' },
            h('span', { class: 'muted small ellipsis', title: s.currentFile }, `Arquivo atual: ${s.currentFile}`),
            h('div', { class: 'bar thin' }, h('div', { class: 'fill', style: `width:${((s.currentFileProgress ?? 0) * 100).toFixed(1)}%` })),
          )
        : '',
    );
  }

  function kv(k: string, v: string, cls = '') {
    return h('div', { class: `kv ${cls}` }, h('span', null, k), h('b', null, v));
  }

  // ---------------------------------------------------------------- jobs

  function filteredJobs(): Job[] {
    const jobs = app.queue.jobs;
    if (filter === 'pending') return jobs.filter((j) => j.status === 'pending' || j.status === 'copying');
    if (filter === 'done') return jobs.filter((j) => j.status === 'verified' || j.status === 'skipped' || j.status === 'simulated');
    if (filter === 'error') return jobs.filter((j) => j.status === 'error' || j.status === 'cancelled');
    return jobs;
  }

  function renderJobHead() {
    const jobs = app.queue.jobs;
    const c = {
      all: jobs.length,
      pending: jobs.filter((j) => j.status === 'pending' || j.status === 'copying').length,
      done: jobs.filter((j) => j.status === 'verified' || j.status === 'skipped' || j.status === 'simulated').length,
      error: jobs.filter((j) => j.status === 'error' || j.status === 'cancelled').length,
    };
    const busy = app.queue.state === 'running' || app.queue.state === 'paused' || app.queue.state === 'stopping';
    const pill = (v: JobFilter, label: string) =>
      h('button', { class: `pill${filter === v ? ' on' : ''}`, onclick: () => ((filter = v), renderJobHead(), list.setItems(filteredJobs(), false)) }, label, h('span', { class: 'n' }, String(c[v])));
    setChildren(
      jobHead,
      h('div', { class: 'pills' }, pill('all', 'Todos'), pill('pending', 'Pendentes'), pill('done', 'Concluídos'), pill('error', 'Erros')),
      h('span', { class: 'spacer' }),
      h('button', { class: 'small', disabled: busy || !c.error, onclick: () => app.queue.retryFailed() }, '↻ Tentar erros de novo'),
      h('button', { class: 'small', disabled: busy || !c.done, onclick: () => (app.queue.clearFinished(), app.emit('jobs')) }, 'Limpar concluídos'),
      h(
        'button',
        { class: 'small', disabled: !c.pending, onclick: () => confirm('Tirar todos os pendentes da fila?') && (app.queue.removePending(), app.emit('jobs')) },
        'Esvaziar pendentes',
      ),
    );
    if (!jobs.length) list.el.setAttribute('data-empty', 'Fila vazia. Selecione jogos na aba 1 e clique em "Adicionar à fila de cópia".');
    else list.el.removeAttribute('data-empty');
  }

  // ---------------------------------------------------------------- abas laterais

  function renderTabs() {
    const t = (v: Tab, label: string) => h('button', { class: `tab2${tab === v ? ' on' : ''}`, onclick: () => ((tab = v), renderTabs()) }, label);
    setChildren(tabsEl, t('opts', 'Ritmo e segurança'), t('gamelist', 'gamelist.xml'), t('log', 'Log'));
    optsPane.hidden = tab !== 'opts';
    glPane.hidden = tab !== 'gamelist';
    logPane.hidden = tab !== 'log';
    if (tab === 'gamelist') renderGamelistPane();
    if (tab === 'log') logBox.scrollTop = logBox.scrollHeight;
  }

  function renderOpts() {
    const q = app.settings.queue;
    const g = app.settings.gamelist;
    const set = () => app.saveSettings();
    const ms: [number, string][] = [
      [0, '0 ms (sem pausa)'],
      [100, '100 ms'],
      [250, '250 ms'],
      [500, '500 ms'],
      [1000, '1 s'],
      [2000, '2 s'],
      [5000, '5 s'],
      [10000, '10 s'],
    ];
    setChildren(
      optsPane,
      h('div', { class: 'group-title' }, 'Ritmo de escrita'),
      h(
        'div',
        { class: 'form' },
        h('label', null, 'Pausa entre arquivos', select(ms, q.delayFileMs, (v) => ((q.delayFileMs = +v), set()))),
        h('label', null, 'Pausa entre jogos', select(ms, q.delayGameMs, (v) => ((q.delayGameMs = +v), set()))),
        h(
          'label',
          null,
          'Limite de velocidade',
          select(
            [
              [0, 'sem limite'],
              [2, '2 MB/s'],
              [5, '5 MB/s'],
              [10, '10 MB/s'],
              [20, '20 MB/s'],
              [40, '40 MB/s'],
            ],
            q.speedLimitMBs,
            (v) => ((q.speedLimitMBs = +v), set()),
          ),
        ),
        h(
          'label',
          null,
          'Bloco de escrita',
          select(
            [
              [0.25, '256 KB'],
              [1, '1 MB'],
              [4, '4 MB'],
              [8, '8 MB'],
            ],
            q.chunkMB,
            (v) => ((q.chunkMB = +v), set()),
          ),
        ),
      ),
      h('div', { class: 'group-title' }, 'Integridade'),
      h(
        'div',
        { class: 'checks' },
        checkbox('Verificar tamanho em bytes após cada arquivo', q.verify, (v) => ((q.verify = v), set())),
        checkbox('Pular arquivos que já existem com o mesmo tamanho (retomar)', q.skipExisting, (v) => ((q.skipExisting = v), set())),
        checkbox('Dry-run: não grava nada, só gera o gamelist.xml', q.dryRun, (v) => ((q.dryRun = v), set())),
        checkbox(
          'Modo MOVER: apaga da base depois de verificar',
          app.settings.move,
          (v) => {
            if (v && !confirm('Modo mover: cada arquivo é apagado da BASE depois de copiado e verificado no alvo. Tem certeza?')) return renderOpts();
            app.settings.move = v;
            set();
          },
          'Vale para os jogos adicionados à fila a partir de agora',
        ),
      ),
      h('div', { class: 'group-title' }, 'gamelist.xml'),
      h(
        'div',
        { class: 'checks' },
        h('label', { class: 'inline' }, 'Gravar a cada', numberInput(q.checkpointEvery, (v) => ((q.checkpointEvery = Math.max(0, Math.round(v))), set()), { min: 0, step: 10, class: 'num' }), 'jogos (e ao pausar/terminar)'),
        checkbox('Enxuto (só campos essenciais)', g.lean, (v) => ((g.lean = v), set())),
        checkbox('Backup gamelist.xml → gamelist.xml.bak', g.backup, (v) => ((g.backup = v), set())),
        checkbox('Renomear gamelist.db do alvo para .bak (força reconstrução)', g.renameDb, (v) => ((g.renameDb = v), set())),
      ),
      app.queue.state === 'running' ? h('p', { class: 'muted small' }, 'Mudanças de ritmo valem a partir do próximo arquivo.') : '',
    );
  }

  function gamelistSystems(): string[] {
    const s = new Set<string>();
    for (const j of app.queue.jobs) if (j.kind === 'game') s.add(j.system);
    for (const k of app.dryRunXml.keys()) s.add(k);
    return [...s].sort();
  }

  async function buildPreview() {
    if (!previewSystem) return;
    const done = app.queue.jobs.filter((j) => j.system === previewSystem && (j.status === 'verified' || j.status === 'skipped' || j.status === 'simulated'));
    if (!done.length && app.dryRunXml.has(previewSystem)) {
      previewXml = app.dryRunXml.get(previewSystem)!;
    } else {
      const out = await flushJobs(done, { ...app.settings.gamelist, dryRun: true });
      previewXml = out.get(previewSystem) ?? '';
    }
    renderGamelistPane();
  }

  function renderGamelistPane() {
    const systems = gamelistSystems();
    if (!previewSystem || !systems.includes(previewSystem)) previewSystem = systems[0] ?? '';
    const lines = previewXml ? previewXml.split('\n') : [];
    const MAX = 400;
    setChildren(
      glPane,
      h('p', { class: 'muted small' }, 'Prévia do gamelist.xml resultante: o que já existe no alvo + os jogos concluídos nesta fila. Ele é gravado automaticamente durante a cópia.'),
      systems.length
        ? h(
            'div',
            { class: 'row' },
            select(
              systems.map((s) => [s, s] as [string, string]),
              previewSystem,
              (v) => ((previewSystem = v), (previewXml = ''), void buildPreview()),
            ),
            h('button', { onclick: () => void buildPreview() }, '⟳ Gerar prévia'),
            h('button', { disabled: !previewXml, onclick: () => (downloadText(`gamelist-${previewSystem}.xml`, previewXml), toast(`gamelist-${previewSystem}.xml baixado`, 'ok')) }, '⬇ Baixar'),
          )
        : h('p', { class: 'muted' }, 'Nenhum jogo na fila ainda.'),
      previewXml
        ? h(
            'div',
            null,
            h('div', { class: 'muted small' }, `${(previewXml.match(/<(game|folder)>/g) ?? []).length} entradas · ${fmtBytes(new Blob([previewXml]).size)}${lines.length > MAX ? ` · mostrando as primeiras ${MAX} linhas` : ''}`),
            h('pre', { class: 'xml' }, lines.slice(0, MAX).join('\n')),
          )
        : '',
    );
  }

  let renderedLogs = 0;
  function renderLog() {
    if (renderedLogs > app.logs.length) {
      logBox.innerHTML = '';
      renderedLogs = 0;
    }
    const stick = logBox.scrollTop + logBox.clientHeight >= logBox.scrollHeight - 20;
    for (; renderedLogs < app.logs.length; renderedLogs++) {
      const l = app.logs[renderedLogs];
      logBox.appendChild(h('div', { class: `l ${l.level}` }, h('span', { class: 'ts' }, l.t.toLocaleTimeString('pt-BR')), l.msg));
    }
    while (logBox.childElementCount > 1000) logBox.firstChild!.remove();
    if (stick) logBox.scrollTop = logBox.scrollHeight;
  }

  // ---------------------------------------------------------------- wiring

  let raf = 0;
  function scheduleJobs() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      list.setItems(filteredJobs());
      renderJobHead();
      renderControls();
    });
  }

  app.on('jobs', scheduleJobs);
  app.on('stats', renderProgress);
  app.on('queueState', () => {
    renderControls();
    renderOpts();
    scheduleJobs();
    if (app.queue.state === 'finished' && tab === 'gamelist') void buildPreview();
  });
  app.on('settings', () => {
    renderOpts();
    renderControls();
  });
  app.on('log', renderLog);
  app.on('disk', renderControls);
  app.on('dryrun', () => {
    if (tab !== 'gamelist') {
      tab = 'gamelist';
      renderTabs();
    }
    void buildPreview();
  });

  renderControls();
  renderProgress();
  renderJobHead();
  renderOpts();
  renderTabs();
  list.setItems(filteredJobs());
  return root;
}
