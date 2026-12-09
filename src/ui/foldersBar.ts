// Barra de pastas (topo da Biblioteca): base, alvo e a estrutura de diretórios base × alvo.
// Fica na mesma tela da seleção de jogos — escolher pastas e escolher jogos é um fluxo só.

import { isDriveRoot, type App } from './app';
import { h, setChildren, toast } from './dom';
import { bindCacheToBase } from '../scan/scanCache';
import { open } from '@tauri-apps/plugin-dialog';
import { Dir, ensureDir, fsb } from '../fs/access';
import { loadPath, savePath } from '../fs/handleStore';
import { inspectBase, type BaseDir } from '../scan/base';

export function foldersBar(app: App, onBaseReady: () => void) {
  const baseSlot = h('div', { class: 'fslot' });
  const targetSlot = h('div', { class: 'fslot' });
  const structSummary = h('span');
  const structBody = h('div', { class: 'popbody down wide' });
  const structPop = h('details', { class: 'pop' }, h('summary', { class: 'btnlike' }, '🗂 Estrutura ', structSummary), structBody);
  // recolhida: uma linha fina "C:\EASYROMS → F:\" para dar mais altura à lista
  const COLLAPSE_KEY = 'pocketvault:foldersbar:collapsed';
  let collapsed = localStorage.getItem(COLLAPSE_KEY) === '1';
  const compact = h('button', { class: 'fb-compact ghost', title: 'Mostrar base e alvo', onclick: () => setCollapsed(false) });
  const collapseBtn = h('button', { class: 'ghost small fb-collapse', title: 'Recolher a barra de pastas', onclick: () => setCollapsed(true) }, '▴');
  const el = h(
    'div',
    { class: 'foldersbar' },
    h('div', { class: 'fb-row' }, baseSlot, h('span', { class: 'fb-arrow' }, '→'), targetSlot, h('span', { class: 'spacer' }), structPop, collapseBtn),
    compact,
  );
  function setCollapsed(v: boolean) {
    collapsed = v;
    localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0');
    renderCollapse();
  }
  function renderCollapse() {
    const can = !!app.base && !!app.target;
    el.classList.toggle('collapsed', can && collapsed);
    collapseBtn.hidden = !can;
    setChildren(
      compact,
      h('span', { class: 'fs-label' }, 'Base'),
      h('span', { class: 'fb-c-name' }, app.base ? app.displayName('base') : '—'),
      h('span', { class: 'fb-arrow' }, '→'),
      h('span', { class: 'fs-label' }, 'Alvo'),
      h('span', { class: 'fb-c-name' }, app.target ? app.displayName('target') : '—'),
      h('span', { class: 'muted small' }, '▾ trocar'),
    );
  }

  document.addEventListener('click', (e) => {
    if (structPop.open && !structPop.contains(e.target as Node)) structPop.open = false;
  });

  // ---------------------------------------------------------------- escolher pastas

  async function exists(path: string): Promise<boolean> {
    return !!(await fsb().stat(path).catch(() => null))?.isDir;
  }

  async function choose(which: 'base' | 'target') {
    try {
      const current = which === 'base' ? app.base : app.target;
      const picked = await open({
        directory: true,
        multiple: false,
        title: which === 'base' ? 'Escolha a pasta base (origem das ROMs)' : 'Escolha o alvo (cartão SD ou pasta de destino)',
        defaultPath: current?.path ?? loadPath(which) ?? undefined,
      });
      if (typeof picked !== 'string' || !picked) return; // cancelou
      savePath(which, picked);
      await setFolder(which, new Dir(picked));
    } catch (e) {
      toast((e as Error).message ?? String(e), 'error');
    }
  }

  /** Abre a pasta lembrada; `quiet` = na abertura do app, sem avisos se não existir. */
  async function reopen(which: 'base' | 'target', quiet = false): Promise<boolean> {
    const path = loadPath(which);
    if (!path) return false;
    if (!(await exists(path))) {
      if (!quiet) toast(`Não encontrei ${path}${which === 'target' ? ' (cartão inserido?)' : ''}.`, 'error');
      return false;
    }
    await setFolder(which, new Dir(path));
    return true;
  }

  async function setFolder(which: 'base' | 'target', handle: Dir) {
    if (which === 'base') {
      await bindCacheToBase(handle);
      app.base = handle;
      app.scans.clear();
      app.selection.clear();
    } else {
      app.target = handle;
      void app.detectDisk();
    }
    app.log(`${which === 'base' ? 'Base' : 'Alvo'}: ${app.displayName(which)}`, 'info');
    await refresh();
    app.emit('folders');
    if (which === 'base' || app.scans.size === 0) onBaseReady();
  }

  async function refresh() {
    if (app.base) {
      try {
        app.baseInfo = await inspectBase(app.base, app.target);
        app.mode = app.baseInfo.baseIsSingleSystem && app.baseInfo.dirs.every((d) => !d.looksLikeSystem) ? 'single' : 'base';
        app.emit('baseInfo');
      } catch (e) {
        toast(`Erro ao ler a base: ${(e as Error).message}`, 'error');
      }
    }
    render();
  }

  // ---------------------------------------------------------------- render

  async function slot(which: 'base' | 'target') {
    const handle = which === 'base' ? app.base : app.target;
    const box = which === 'base' ? baseSlot : targetSlot;
    const saved = handle ? null : loadPath(which);
    const info = app.baseInfo;
    let detail = '';
    if (handle && info && which === 'base') detail = app.mode === 'single' ? 'pasta de um sistema' : `${info.dirs.filter((d) => d.looksLikeSystem && d.entryCount > 0).length} sistemas`;
    if (handle && info && which === 'target') detail = info.targetEmpty ? 'vazio' : `${info.dirs.filter((d) => d.inTarget).length}/${info.dirs.length} pastas`;
    setChildren(
      box,
      h('span', { class: 'fs-icon' }, which === 'base' ? '📦' : '💾'),
      h(
        'div',
        { class: 'fs-text' },
        h('span', { class: 'fs-label' }, which === 'base' ? 'Base · origem' : 'Alvo · destino'),
        handle
          ? h('span', { class: 'fs-name', title: handle.path }, app.displayName(which), h('span', { class: 'muted small' }, ` ${detail}`))
          : h('span', { class: 'fs-name muted' }, which === 'base' ? 'nenhuma (ex.: C:\\EASYROMS)' : 'nenhum (ex.: F:\\)'),
      ),
      h('button', { class: handle ? 'small' : 'primary small', onclick: () => choose(which) }, handle ? 'Trocar' : 'Escolher…'),
      saved
        ? h(
            'button',
            {
              class: 'ghost small reopen',
              title: `Reabrir "${saved}"`,
              onclick: async (e: Event) => {
                const btn = e.currentTarget as HTMLButtonElement;
                if (btn.classList.contains('busy')) return;
                btn.classList.add('busy');
                btn.disabled = true;
                btn.lastChild!.textContent = ' Abrindo…';
                try {
                  await reopen(which);
                } finally {
                  btn.classList.remove('busy');
                  btn.disabled = false;
                  btn.lastChild!.textContent = ' Reabrir';
                }
              },
            },
            h('span', { class: 'spin-icon' }, '↺'),
            h('span', null, ' Reabrir'),
          )
        : '',
    );
  }

  function renderStructure() {
    const info = app.baseInfo;
    if (!app.base || !info || app.mode === 'single') {
      structPop.hidden = !app.base;
      setChildren(structSummary);
      setChildren(
        structBody,
        app.mode === 'single' && app.base
          ? h(
              'div',
              null,
              h('b', null, 'A base é a pasta de UM sistema'),
              h('p', { class: 'muted small' }, 'Tem gamelist.xml ou ROMs na raiz, então o alvo é usado direto como pasta desse sistema.'),
              h('button', { class: 'small', onclick: () => ((app.mode = 'base'), app.emit('baseInfo'), render()) }, 'Não, tratar como base com subpastas'),
            )
          : '',
      );
      return;
    }
    structPop.hidden = false;
    const hide = app.settings.hideEmptyDirs;
    const visible = info.dirs.filter((d) => !hide || d.entryCount > 0);
    const missing = visible.filter((d) => !d.inTarget);
    const hiddenMissing = info.dirs.filter((d) => !d.inTarget && !visible.includes(d));
    setChildren(structSummary, app.target ? h('span', { class: `badge ${missing.length ? 'warn' : 'yes'}` }, missing.length ? `${missing.length} faltam no alvo` : 'alvo em dia') : '');

    const toggle = h('input', { type: 'checkbox', checked: hide });
    toggle.addEventListener('change', () => {
      app.settings.hideEmptyDirs = toggle.checked;
      app.saveSettings();
      renderStructure();
    });
    const labelInput = (which: 'base' | 'target') => {
      const i = h('input', { class: 'label-input', placeholder: which === 'base' ? 'ex.: C:\\EASYROMS' : 'ex.: F:\\ cartão 128 GB', value: app.settings.labels[which] });
      i.addEventListener('change', () => {
        app.settings.labels[which] = i.value;
        app.saveSettings();
        app.emit('folders');
      });
      return i;
    };
    // com caminhos reais o nome já aparece completo; apelido só é útil para identificar o cartão
    const needLabel = !!app.target && isDriveRoot(app.target);

    setChildren(
      structBody,
      h(
        'div',
        { class: 'dirs-head' },
        h('div', null, h('b', null, 'Base × alvo'), h('div', { class: 'muted small' }, `${visible.length} pastas${info.dirs.length - visible.length ? ` · ${info.dirs.length - visible.length} vazias ocultas` : ''}`)),
        h('span', { class: 'spacer' }),
        h('label', { class: 'switch small' }, toggle, h('span', null, 'Ocultar pastas vazias')),
      ),
      app.target && info.targetEmpty ? h('div', { class: 'banner warn small' }, h('b', null, 'O alvo está vazio. '), 'Crie a estrutura de pastas e depois mande os jogos aos poucos.') : '',
      h(
        'div',
        { class: 'dirlist' },
        h('div', { class: 'dirrow head' }, h('span', null, 'Pasta'), h('span', null, 'Tipo'), h('span', { class: 'num' }, 'Itens'), h('span', null, 'No alvo')),
        ...visible.map(dirRow),
      ),
      hiddenMissing.length ? h('p', { class: 'muted small' }, `Também faltam ${hiddenMissing.length} pasta(s) vazia(s), ocultas: ${hiddenMissing.map((d) => d.name).join(', ')}.`) : '',
      h(
        'div',
        { class: 'toolbar' },
        h('button', { class: 'ghost small', onclick: () => void refresh() }, '⟳ Atualizar'),
        h('span', { class: 'spacer' }),
        h('button', { class: 'primary', disabled: !app.target || !missing.length, onclick: () => void createDirs(missing) }, `Criar ${missing.length} pasta(s) que faltam no alvo`),
      ),
      needLabel
        ? h(
            'div',
            { class: 'labels' },
            h('div', { class: 'muted small' }, 'Apelido opcional para reconhecer o cartão (ex.: "F:\ cartão 128 GB"):'),
            h('div', { class: 'row' }, h('label', { class: 'inline small' }, 'Alvo', labelInput('target'))),
          )
        : '',
    );
  }

  function dirRow(d: BaseDir) {
    const status = !app.target
      ? h('span', { class: 'muted' }, '—')
      : !d.inTarget
        ? h('span', { class: 'badge no' }, 'não existe')
        : d.targetEntryCount === 0
          ? h('span', { class: 'badge warn' }, 'vazia')
          : h('span', { class: 'badge yes' }, `${d.targetEntryCount.toLocaleString('pt-BR')} itens`);
    return h(
      'div',
      { class: 'dirrow' },
      h('span', { class: 'dname' }, d.name),
      h('span', { class: 'muted' }, d.hasGamelist ? 'sistema · gamelist' : d.looksLikeSystem ? 'sistema' : 'pasta'),
      h('span', { class: 'num' }, d.entryCount.toLocaleString('pt-BR')),
      h('span', null, status),
    );
  }

  async function createDirs(dirs: BaseDir[]) {
    if (!app.target || !dirs.length) return;
    try {
      for (const d of dirs) await ensureDir(app.target, d.name);
      app.log(`Criadas ${dirs.length} pasta(s) no alvo: ${dirs.map((d) => d.name).join(', ')}`, 'ok');
      toast(`${dirs.length} pasta(s) criadas no alvo.`, 'ok');
      await refresh();
    } catch (e) {
      toast(`Erro ao criar pastas: ${(e as Error).message}`, 'error');
    }
  }

  function render() {
    renderCollapse();
    void slot('base');
    void slot('target');
    renderStructure();
  }

  app.on('folders', render);
  app.on('queueState', () => app.queue.state === 'finished' && app.base && void refresh());
  render();

  // reabre sozinho as últimas pastas (alvo primeiro, para a base já comparar com ele)
  void (async () => {
    await reopen('target', true).catch(() => false);
    await reopen('base', true).catch(() => false);
  })();
  return { el, choose };
}
