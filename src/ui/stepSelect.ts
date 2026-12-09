// Aba 1 — Pastas e jogos, em 3 colunas.
// Esquerda: barra lateral de sistemas. Centro: pastas, filtros e a lista densa virtualizada.
// Direita: preview do jogo ativo. Rodapé fixo com totais e ações.

import type { App } from './app';
import { h, setChildren, toast, select, numberInput } from './dom';
import { VirtualList } from './virtualList';
import { scanSystem, compareWithTarget, scanFromCache, filePathFor } from '../scan/scanner';
import type { Game, SystemScan } from '../scan/types';
import { gameCopySize, mediaCategory, planFolderCopy, planGame, type MediaChoice } from '../queue/planner';
import { gamelistForGames, regenerateDestination, removeFromDestination } from '../gamelist/writer';
import { fmtBytes, sleep } from '../util/format';
import { saveTextAs } from './saveFile';
import { deleteScanCache, diffSummary, loadScanCache, sameIndex, saveScanCache } from '../scan/scanCache';
import { fsb, tryGetDir } from '../fs/access';
import { POPULAR, systemLabel, systemMeta } from '../data/systemsMetadata';
import { systemIcon } from './systemIcons';
import type { MediaField } from '../xml/gamelist';

type MediaFilter = 'all' | 'with' | 'without';
type TargetFilter = 'all' | 'missing' | 'present';
type Sort = 'name' | 'size-desc' | 'size-asc' | 'system';

interface Item {
  scan: SystemScan;
  g: Game;
}

/** Pastas que não são de jogos e ficam fora de "Todos". */
const NON_GAME_DIRS = new Set(['bios', 'themes', 'tools', 'backup', 'backups', 'screenshots', 'saves']);

export function stepSelect(app: App) {
  // ---------------------------------------------------------------- estado
  let systemFilter = 'all';
  let search = '';
  let mediaFilter: MediaFilter = 'all';
  let targetFilter: TargetFilter = 'all';
  let onlySelected = false;
  let sort: Sort = 'name';
  let items: Item[] = [];
  let lastClicked = -1;
  let active: Item | null = null;
  const scanning = new Map<string, Promise<SystemScan | null>>();
  let scanStatus = '';
  let previewUrls: string[] = [];

  // ---------------------------------------------------------------- estrutura
  const root = h('section', { class: 'step step-select' });
  const searchInput = h('input', { type: 'search', class: 'search', placeholder: 'Buscar título ou nome de arquivo…' });
  const filterRow = h('div', { class: 'filters' });
  // barra lateral de sistemas
  const sysTitle = h('span', { class: 'sb-title' }, 'Sistemas');
  const sysQueryInput = h('input', { type: 'search', class: 'sb-filter', placeholder: 'Filtrar console…' });
  const sysList = h('div', { class: 'sb-list' });
  const sysMore = h('button', { class: 'sb-more ghost' });
  const sysEmptyCb = h('input', { type: 'checkbox' });
  const sysEmptyLabel = h('span');
  const sysEmptyToggle = h('label', { class: 'switch small sb-empty' }, sysEmptyCb, sysEmptyLabel);
  const sidebar = h(
    'aside',
    { class: 'sysbar' },
    h('div', { class: 'sb-head' }, sysTitle),
    h('div', { class: 'sb-search' }, sysQueryInput),
    sysList,
    h('div', { class: 'sb-foot' }, sysMore, sysEmptyToggle),
  );
  const topSlot = h('div', { class: 'top-slot' });
  const status = h('span', { class: 'scanstatus muted small' });
  const revalEl = h('span', { class: 'revalstatus muted small' });
  const listCount = h('span', { class: 'muted' });
  const inspector = h('aside', { class: 'inspector' });

  // overlay de leitura: bloqueia a tela enquanto os jogos são indexados
  const ovTitle = h('div', { class: 'ov-title' }, 'Lendo jogos…');
  const ovSys = h('div', { class: 'ov-sys' });
  const ovFill = h('div', { class: 'fill' });
  const ovPhase = h('div', { class: 'ov-phase muted small' });
  const ovCancel = h('button', { class: 'ghost small', onclick: () => cancelScan() }, 'Cancelar leitura');
  const overlay = h(
    'div',
    { class: 'scan-overlay', hidden: true },
    h('div', { class: 'ov-card' }, h('div', { class: 'pad-spinner', 'aria-hidden': 'true' }, '🎮'), ovTitle, ovSys, h('div', { class: 'bar' }, ovFill), ovPhase, ovCancel),
  );
  let batchTotal = 0;
  let batchDone = 0;
  let scanAbort: AbortController | null = null;
  let userCancelled = false;

  /** o overlay só aparece quando há leitura de verdade no disco (abrir do cache é instantâneo) */
  let diskScanActive = false;
  function updateOverlay(system?: string, phase?: string) {
    const busy = scanning.size > 0 || scanAllRunning;
    if (!busy) diskScanActive = false;
    overlay.hidden = !(busy && diskScanActive);
    if (overlay.hidden) return;
    const total = Math.max(batchTotal, batchDone + scanning.size);
    ovSys.textContent = total > 1 ? `Sistema ${Math.min(batchDone + 1, total)} de ${total}${system ? ` · ${system}` : ''}` : system ?? '';
    ovFill.style.width = `${total ? (batchDone / total) * 100 : 0}%`;
    if (phase !== undefined) ovPhase.textContent = phase;
  }

  function cancelScan() {
    userCancelled = true;
    scanAbort?.abort();
  }

  const list = new VirtualList<Item>({ rowHeight: 48, className: 'gamelist', renderRow: (it, i, el) => renderRow(it, i, el) });
  list.el.tabIndex = 0;

  // rodapé (montado uma vez; só textos/barras são atualizados, para não fechar popovers)
  const fCount = h('b', { class: 'f-count' });
  const fSize = h('span', { class: 'f-size' });
  const fMedia = h('div', { class: 'f-media' });
  const fSpaceSummary = h('span');
  const fSpaceBar = h('div', { class: 'minibar' });
  const fSpaceBody = h('div', { class: 'popbody space-body' });
  const fSpace = h('details', { class: 'pop' }, h('summary', null, h('span', { class: 'f-label' }, 'Espaço'), fSpaceSummary, fSpaceBar), fSpaceBody);
  const fMoreBody = h('div', { class: 'popbody menu' });
  const fMore = h('details', { class: 'pop right' }, h('summary', { class: 'btnlike' }, 'Mais ações ▾'), fMoreBody);
  const fClear = h('button', { onclick: () => clearSelection() }, 'Limpar seleção');
  const fAdd = h('button', { class: 'primary big', onclick: () => void addToQueue() }, 'Adicionar à fila de cópia →');
  const footer = h(
    'footer',
    { class: 'actionbar' },
    h('div', { class: 'f-sel' }, fCount, fSize),
    h('span', { class: 'vsep' }),
    fMedia,
    h('span', { class: 'vsep' }),
    fSpace,
    h('span', { class: 'spacer' }),
    fMore,
    fClear,
    fAdd,
  );

  root.append(
    h(
      'div',
      { class: 'split split3' },
      sidebar,
      h(
        'div',
        { class: 'master' },
        topSlot,
        h('div', { class: 'filterbar' }, h('div', { class: 'filters-top' }, searchInput, filterRow)),
        h(
          'div',
          { class: 'tablewrap' },
          h(
            'div',
            { class: 'thead' },
            h('span', { class: 'c-chk' }),
            h('span', { class: 'c-title' }, 'Jogo', listCount, revalEl, status),
            h('span', { class: 'c-sys' }, 'Sistema'),
            h('span', { class: 'c-media' }, 'Mídia'),
            h('span', { class: 'c-size' }, 'Tamanho'),
            h('span', { class: 'c-tgt' }, 'No alvo'),
          ),
          list.el,
        ),
      ),
      inspector,
    ),
    footer,
    overlay,
  );

  // fecha popovers ao clicar fora
  document.addEventListener('click', (e) => {
    for (const d of [fSpace, fMore]) if (d.open && !d.contains(e.target as Node)) d.open = false;
  });

  // ---------------------------------------------------------------- varredura

  function systemsAvailable(): string[] {
    if (!app.base) return [];
    if (app.mode === 'single') return [app.base.name];
    return (app.baseInfo?.dirs ?? []).filter((d) => d.looksLikeSystem && d.entryCount > 0).map((d) => d.name);
  }

  function systemsForAll(): string[] {
    return systemsAvailable().filter((s) => !NON_GAME_DIRS.has(s.toLowerCase()));
  }

  function ensureScanned(system: string, force = false): Promise<SystemScan | null> {
    if (!force && app.scans.has(system)) return Promise.resolve(app.scans.get(system)!);
    if (!force && scanning.has(system)) return scanning.get(system)!;
    const p = (async () => {
      try {
        if (!force) {
          updateOverlay(system, 'Abrindo do cache…');
          const cached = await loadFromCache(system);
          if (cached) return cached;
        }
        const dir = await app.sourceDirFor(system);
        if (!dir) throw new Error(`Pasta "${system}" não encontrada na base.`);
        diskScanActive = true;
        updateOverlay(system, 'Listando arquivos…');
        const scan = await scanSystem(
          dir,
          system,
          (pr) => {
            const msg = `${pr.phase}… ${pr.count.toLocaleString('pt-BR')} arquivos`;
            setStatus(`${system}: ${msg}`);
            updateOverlay(system, msg);
          },
          scanAbort?.signal,
        );
        updateOverlay(system, 'Comparando com o alvo…');
        await compareWithTarget(scan, await app.targetDirFor(system, false));
        if (force) app.selection.delete(system);
        app.scans.set(system, scan);
        void saveScanCache(scan.record);
        return scan;
      } catch (e) {
        if ((e as DOMException).name !== 'AbortError') toast(`Erro ao ler ${system}: ${(e as Error).message}`, 'error');
        return null;
      } finally {
        scanning.delete(system);
        batchDone++;
        if (scanning.size === 0 && !scanAllRunning) {
          batchDone = 0;
          batchTotal = 0;
        }
        updateOverlay();
        if (!scanAllRunning) setStatus('');
        scheduleRebuild();
      }
    })();
    scanning.set(system, p);
    if (!scanAllRunning) {
      scanAbort = scanAbort && !scanAbort.signal.aborted ? scanAbort : new AbortController();
      batchTotal = Math.max(batchTotal, batchDone + scanning.size);
    }
    updateOverlay(system);
    renderSidebar();
    return p;
  }

  // ---------------------------------------------------------------- cache + conferência em segundo plano

  async function loadFromCache(system: string): Promise<SystemScan | null> {
    const rec = await loadScanCache(system);
    if (!rec) return null;
    const dir = await app.sourceDirFor(system);
    if (!dir) return null;
    const scan = scanFromCache(dir, rec);
    scan.fromCache = true;
    await compareWithTarget(scan, await app.targetDirFor(system, false));
    app.scans.set(system, scan);
    queueRevalidate(system);
    return scan;
  }

  const revalQueue: string[] = [];
  let revalRunning = false;
  let revalAbort: AbortController | null = null;
  let revalDone = 0;
  let revalTotal = 0;
  let revalChanged: string[] = [];

  function queueRevalidate(system: string) {
    if (!revalQueue.includes(system)) {
      revalQueue.push(system);
      revalTotal++;
    }
    void runRevalidate();
  }

  function renderReval(system?: string) {
    revalEl.textContent = revalRunning && system ? `↻ conferindo a base ${Math.min(revalDone + 1, revalTotal)}/${revalTotal} · ${system}` : '';
    revalEl.title = 'A lista abriu do cache. Cada sistema é conferido com o disco em segundo plano; o que mudou é atualizado sozinho.';
  }

  function remapSelection(system: string, old: SystemScan, fresh: SystemScan) {
    const sel = app.selection.get(system);
    if (!sel?.size) return;
    const relById = new Map(old.games.map((g) => [g.id, g.rel]));
    const idByRel = new Map(fresh.games.map((g) => [g.rel, g.id]));
    const next = new Set<number>();
    for (const id of sel) {
      const nid = idByRel.get(relById.get(id) ?? '');
      if (nid !== undefined) next.add(nid);
    }
    app.selection.set(system, next);
  }

  async function runRevalidate() {
    if (revalRunning) return;
    revalRunning = true;
    revalAbort = new AbortController();
    const signal = revalAbort.signal;
    try {
      while (revalQueue.length && !signal.aborted) {
        // não disputa o disco com uma leitura em primeiro plano
        while ((scanning.size > 0 || scanAllRunning) && !signal.aborted) await sleep(300);
        const system = revalQueue.shift()!;
        const old = app.scans.get(system);
        if (!old?.fromCache) {
          revalDone++;
          continue;
        }
        renderReval(system);
        const baseAtStart = app.base;
        try {
          const fresh = await scanSystem(old.dir, system, undefined, signal, old.record);
          // relido por outro caminho, ou a base foi trocada nesse meio-tempo
          if (app.scans.get(system) !== old || app.base !== baseAtStart) continue;
          if (sameIndex(old.record, fresh.record)) {
            // nada mudou: mantém a lista (e a seleção)
            old.fromCache = false;
          } else {
            await compareWithTarget(fresh, await app.targetDirFor(system, false));
            remapSelection(system, old, fresh);
            app.scans.set(system, fresh);
            const d = diffSummary(old.record, fresh.record);
            revalChanged.push(`${system} (+${d.added} / −${d.removed} arquivos)`);
            app.log(`Base mudou em ${system}: +${d.added} / −${d.removed} arquivos. Lista atualizada.`, 'info');
            scheduleRebuild();
            app.emit('selection');
          }
          await saveScanCache(fresh.record);
        } catch (e) {
          if ((e as DOMException).name === 'AbortError') break;
          app.log(`Não consegui conferir ${system}: ${(e as Error).message}`, 'warn');
        } finally {
          revalDone++;
        }
      }
    } finally {
      revalRunning = false;
      if (!revalQueue.length || signal.aborted) {
        if (revalChanged.length && !signal.aborted) toast(`A base mudou desde a última vez. Atualizei: ${revalChanged.join(', ')}.`, 'info');
        revalChanged = [];
        revalDone = 0;
        revalTotal = 0;
      }
      renderReval();
    }
  }

  function stopRevalidate() {
    revalAbort?.abort();
    revalQueue.length = 0;
  }

  async function rereadAll() {
    if (!confirm('Reler a base inteira do disco? Isso apaga o cache e limpa a seleção. Com muitos jogos pode demorar.')) return;
    stopRevalidate();
    await deleteScanCache();
    app.scans.clear();
    app.selection.clear();
    userCancelled = false;
    afterSelectionChange();
    scheduleRebuild();
    void scanAll(true);
  }

  let scanAllRunning = false;
  async function scanAll(force = false) {
    if (scanAllRunning) return;
    const todo = systemsForAll().filter((s) => !app.scans.has(s));
    if (!todo.length) return;
    scanAllRunning = true;
    scanAbort = new AbortController();
    batchTotal = todo.length;
    batchDone = 0;
    try {
      for (let i = 0; i < todo.length; i++) {
        if (scanAbort.signal.aborted) break;
        setStatus(`Lendo sistemas ${i + 1}/${todo.length}: ${todo[i]}…`);
        await ensureScanned(todo[i], force);
      }
    } finally {
      scanAllRunning = false;
      batchTotal = 0;
      batchDone = 0;
      updateOverlay();
      scheduleRebuild();
      if (scanAbort.signal.aborted) toast('Leitura cancelada. Os sistemas já lidos continuam na lista; clique num sistema na barra lateral para ler o resto.', 'info');
      setStatus('');
    }
  }

  function setStatus(s: string) {
    scanStatus = s;
    status.textContent = s;
  }

  // ---------------------------------------------------------------- filtros

  let searchTimer: ReturnType<typeof setTimeout>;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      search = searchInput.value.trim().toLowerCase();
      rebuild(false);
    }, 150);
  });

  function renderFilterRow() {
    const onlyCb = h('input', { type: 'checkbox', checked: onlySelected });
    onlyCb.addEventListener('change', () => ((onlySelected = onlyCb.checked), rebuild(false)));
    setChildren(
      filterRow,
      select(
        [
          ['all', 'Mídia: todos'],
          ['with', 'Com capa/vídeo'],
          ['without', 'Sem mídia'],
        ],
        mediaFilter,
        (v) => ((mediaFilter = v as MediaFilter), rebuild(false)),
      ),
      select(
        [
          ['all', 'Alvo: todos'],
          ['missing', 'Ainda não estão no alvo'],
          ['present', 'Já estão no alvo'],
        ],
        targetFilter,
        (v) => ((targetFilter = v as TargetFilter), rebuild(false)),
      ),
      select(
        [
          ['name', 'Ordem: título'],
          ['system', 'Ordem: sistema'],
          ['size-desc', 'Maior primeiro'],
          ['size-asc', 'Menor primeiro'],
        ],
        sort,
        (v) => ((sort = v as Sort), rebuild(false)),
      ),
      h('label', { class: 'switch' }, onlyCb, h('span', null, 'Só selecionados')),
    );
  }

  // ---------------------------------------------------------------- barra lateral de sistemas

  /** quantos sistemas aparecem antes de "+ Outros" */
  const TOP_N = 14;
  let sysQuery = '';
  let sysShowAll = false;
  let sysShowEmpty = false;
  interface SysEl {
    el: HTMLButtonElement;
    n: HTMLElement;
    sel: HTMLElement;
  }
  const sysEls = new Map<string, SysEl>();
  // favoritos: lembrados entre aberturas, ficam numa seção no topo
  const FAV_KEY = 'pocketvault:favsystems';
  const favs = new Set<string>((() => {
    try {
      return JSON.parse(localStorage.getItem(FAV_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  })());
  function toggleFav(value: string) {
    favs.has(value) ? favs.delete(value) : favs.add(value);
    localStorage.setItem(FAV_KEY, JSON.stringify([...favs]));
    renderSidebarNow();
  }

  sysQueryInput.addEventListener('input', () => {
    sysQuery = sysQueryInput.value.trim().toLowerCase();
    renderSidebarNow();
  });
  sysMore.addEventListener('click', () => ((sysShowAll = !sysShowAll), renderSidebarNow()));
  sysEmptyCb.addEventListener('change', () => ((sysShowEmpty = sysEmptyCb.checked), renderSidebarNow()));

  function sysEl(value: string): SysEl {
    let e = sysEls.get(value);
    if (e) return e;
    const isAll = value === 'all';
    const lbl = isAll ? { name: 'Todos', slug: null } : systemLabel(value);
    const n = h('span', { class: 'si-n' });
    const sel = h('span', { class: 'si-sel' });
    const star = isAll
      ? ''
      : h(
          'span',
          {
            class: 'si-star',
            role: 'button',
            title: 'Favoritar',
            onclick: (e: Event) => {
              e.stopPropagation();
              toggleFav(value);
            },
          },
          '★',
        );
    const el = h(
      'button',
      { class: 'sys-item', title: isAll ? 'Todos os sistemas' : value, onclick: () => setSystem(value) },
      systemIcon(isAll ? 'all' : systemMeta(value).iconType),
      h('span', { class: 'si-name' }, lbl.name, lbl.slug ? h('span', { class: 'si-slug' }, ` (${lbl.slug})`) : ''),
      sel,
      n,
      star,
    ) as HTMLButtonElement;
    e = { el, n, sel };
    sysEls.set(value, e);
    return e;
  }

  function paintSys(value: string, count: number | undefined, busy: boolean, partial: boolean, selected: number) {
    const e = sysEl(value);
    e.el.classList.toggle('on', systemFilter === value);
    const fav = favs.has(value);
    e.el.classList.toggle('fav', fav);
    const st = e.el.querySelector('.si-star') as HTMLElement | null;
    if (st) st.title = fav ? 'Tirar dos favoritos' : 'Favoritar (fica no topo)';
    e.n.textContent = count !== undefined ? count.toLocaleString('pt-BR') : busy ? '…' : '';
    e.n.classList.toggle('partial', partial);
    e.sel.textContent = selected ? `✓${selected.toLocaleString('pt-BR')}` : '';
    e.sel.title = selected ? `${selected} selecionado(s)` : '';
    return e.el;
  }

  // contadores atualizados no máximo a cada 120 ms (a lista não pula durante a leitura)
  let sidebarTimer: ReturnType<typeof setTimeout> | 0 = 0;
  function renderSidebar() {
    if (sidebarTimer) return;
    sidebarTimer = setTimeout(() => {
      sidebarTimer = 0;
      renderSidebarNow();
    }, 120);
  }

  function renderSidebarNow() {
    if (sidebarTimer) clearTimeout(sidebarTimer), (sidebarTimer = 0);
    const sys = systemsAvailable();
    const count = (s: string) => app.scans.get(s)?.games.length;
    const selCount = (s: string) => app.selection.get(s)?.size ?? 0;
    const entries = new Map((app.baseInfo?.dirs ?? []).map((d) => [d.name, d.entryCount]));
    const isEmpty = (s: string) => count(s) === 0;
    const empties = sys.filter(isEmpty);
    const nonEmpty = sys.filter((s) => !isEmpty(s));
    let vis = sysShowEmpty ? sys : nonEmpty;
    if (sysQuery) {
      vis = vis.filter((s) => s.toLowerCase().includes(sysQuery) || systemMeta(s).displayName.toLowerCase().includes(sysQuery));
    }
    // ordem estável desde o início (não depende da leitura): os mais populares primeiro,
    // depois pelo número de itens na pasta; pastas de apoio (bios, themes…) ficam no fim
    const pop = (s: string) => {
      const i = POPULAR.indexOf(s.toLowerCase());
      return i < 0 ? POPULAR.length : i;
    };
    const rank = (s: string) => (NON_GAME_DIRS.has(s.toLowerCase()) ? -1 : (entries.get(s) ?? 0));
    const ranked = [...vis].sort((a, b) => pop(a) - pop(b) || rank(b) - rank(a) || NAME_COLLATOR.compare(a, b));
    const favList = ranked.filter((s) => favs.has(s));
    const others = ranked.filter((s) => !favs.has(s));
    let top = others;
    let rest: string[] = [];
    if (!sysQuery && others.length > TOP_N + 1) {
      top = others.slice(0, TOP_N);
      rest = others.slice(TOP_N).sort((a, b) => NAME_COLLATOR.compare(a, b));
      // o sistema escolhido sempre aparece
      if (!sysShowAll && rest.includes(systemFilter)) top = [...top, systemFilter];
    }

    const all = systemsForAll();
    const loaded = all.filter((s) => app.scans.has(s));
    const totalAll = loaded.reduce((a, s) => a + (count(s) ?? 0), 0);
    const totalSel = all.reduce((a, s) => a + selCount(s), 0);
    const busy = (s: string) => scanning.has(s) || (scanAllRunning && !app.scans.has(s));
    const nodes: Node[] = [];
    if (sys.length > 1 && !sysQuery) nodes.push(paintSys('all', loaded.length ? totalAll : undefined, scanAllRunning, loaded.length < all.length, totalSel));
    if (favList.length) {
      nodes.push(h('div', { class: 'sb-group first' }, '★ Favoritos'));
      for (const s of favList) nodes.push(paintSys(s, count(s), busy(s), false, selCount(s)));
      if (top.length) nodes.push(h('div', { class: 'sb-group' }, 'Sistemas'));
    }
    for (const s of top) nodes.push(paintSys(s, count(s), busy(s), false, selCount(s)));
    if (sysShowAll && rest.length) {
      nodes.push(h('div', { class: 'sb-group' }, `Outros ${rest.length}`));
      for (const s of rest) nodes.push(paintSys(s, count(s), busy(s), false, selCount(s)));
    }
    if (!nodes.length) nodes.push(h('div', { class: 'sb-none muted small' }, !app.base ? 'Escolha a pasta base.' : sysQuery ? 'Nenhum console com esse nome.' : 'Nenhum sistema.'));
    sysList.replaceChildren(...nodes);

    sysTitle.textContent = `Sistemas (${nonEmpty.length.toLocaleString('pt-BR')})`;
    sysMore.hidden = !!sysQuery || !rest.length;
    sysMore.textContent = sysShowAll ? '− Mostrar menos' : `+ Outros ${rest.length} sistemas (ver todos)`;
    sysEmptyToggle.hidden = !empties.length;
    sysEmptyCb.checked = sysShowEmpty;
    sysEmptyLabel.textContent = `Mostrar vazias (${empties.length})`;
  }

  function setSystem(value: string) {
    userCancelled = false;
    systemFilter = value;
    renderSidebarNow();
    rebuild(false);
    renderFooter();
    if (value === 'all') void scanAll();
    else void ensureScanned(value);
  }

  let rebuildRaf = 0;
  function scheduleRebuild() {
    if (rebuildRaf) return;
    // durante a leitura de todos os sistemas, remonta a lista no máximo 1x/s (e no fim)
    if (scanAllRunning && performance.now() - lastRebuildAt < 1000) return;
    rebuildRaf = requestAnimationFrame(() => {
      rebuildRaf = 0;
      lastRebuildAt = performance.now();
      renderSidebar();
      rebuild(true);
    });
  }
  let lastRebuildAt = 0;

  function rebuild(keepScroll: boolean) {
    const names = systemFilter === 'all' ? systemsForAll() : [systemFilter];
    const scans = names.map((s) => app.scans.get(s)).filter((s): s is SystemScan => !!s);
    const out: Item[] = [];
    for (const scan of scans) {
      const sel = app.selection.get(scan.system);
      for (const g of scan.games) {
        if (search && !g.search.includes(search)) continue;
        if (mediaFilter === 'with' && !(g.media.image || g.media.video || g.media.thumbnail || g.media.boxart || g.media.mix)) continue;
        if (mediaFilter === 'without' && Object.keys(g.media).length > 0) continue;
        if (targetFilter === 'missing' && g.target === 'yes') continue;
        if (targetFilter === 'present' && g.target !== 'yes' && g.target !== 'diff') continue;
        if (onlySelected && !sel?.has(g.id)) continue;
        out.push({ scan, g });
      }
    }
    const size = (it: Item) => it.g.romSize + it.g.mediaSize;
    if (sort === 'size-desc') out.sort((a, b) => size(b) - size(a));
    else if (sort === 'size-asc') out.sort((a, b) => size(a) - size(b));
    else if (sort === 'system') out.sort((a, b) => a.scan.system.localeCompare(b.scan.system) || a.g.id - b.g.id);
    else if (scans.length > 1) out.sort((a, b) => NAME_COLLATOR.compare(a.g.name, b.g.name));
    items = out;
    lastClicked = -1;
    list.setItems(items, keepScroll);
    const waiting = names.some((s) => !app.scans.has(s));
    if (!app.base) list.el.setAttribute('data-empty', 'Escolha a pasta base (ex.: C:\\EASYROMS) na barra acima para listar os jogos.');
    else if (!items.length && !waiting) list.el.setAttribute('data-empty', 'Nenhum jogo com esses filtros.');
    else list.el.removeAttribute('data-empty');
    listCount.textContent = ` · ${items.length.toLocaleString('pt-BR')}${waiting ? ' (carregando…)' : ''}`;
    if (active && !items.includes(active)) {
      const still = items.find((it) => it.g === active!.g);
      if (still) active = still;
      else if (!keepScroll) inspectorEmpty(); // trocou de sistema/filtro e o jogo saiu da lista
    }
    renderFooter();
  }

  // ---------------------------------------------------------------- linhas

  function isSel(it: Item) {
    return app.selection.get(it.scan.system)?.has(it.g.id) ?? false;
  }

  function renderRow(it: Item, i: number, el: HTMLElement) {
    const { g, scan } = it;
    const checked = isSel(it);
    el.className = `vrow game${checked ? ' sel' : ''}${active?.g === g ? ' active' : ''}`;
    const m = g.media;
    const img = !!(m.image || m.thumbnail || m.boxart || m.mix);
    const vid = !!m.video;
    const whl = !!(m.marquee || m.wheel);
    const tgt =
      g.target === 'yes'
        ? '<span class="badge yes">no alvo</span>'
        : g.target === 'diff'
          ? '<span class="badge err" title="Existe no alvo com tamanho diferente">diferente</span>'
          : '<span class="muted">—</span>';
    el.innerHTML =
      `<span class="c-chk"><input type="checkbox"${checked ? ' checked' : ''}></span>` +
      `<span class="c-title"><span class="t1"></span><span class="t2"></span></span>` +
      `<span class="c-sys"><span class="badge sys"></span></span>` +
      `<span class="c-media"><span class="mb${img ? ' on' : ''}">IMG</span><span class="mb${vid ? ' on' : ''}">VID</span><span class="mb${whl ? ' on' : ''}">WHL</span></span>` +
      `<span class="c-size">${fmtBytes(gameCopySize(scan, g, app.settings.media))}</span>` +
      `<span class="c-tgt">${tgt}</span>`;
    const t1 = el.querySelector('.t1') as HTMLElement;
    t1.textContent = g.kind === 'folder' ? `📁 ${g.name}` : g.name;
    t1.title = g.name;
    const t2 = el.querySelector('.t2') as HTMLElement;
    t2.textContent = g.romFiles.length > 1 && g.kind === 'file' ? `${g.rel}  · +${g.romFiles.length - 1} arquivo(s)` : g.rel;
    t2.title = g.romFiles.join('\n');
    (el.querySelector('.badge.sys') as HTMLElement).textContent = scan.system;
    const cb = el.querySelector('input') as HTMLInputElement;
    cb.addEventListener('click', (e) => {
      e.stopPropagation();
      toggle(i, cb.checked, (e as MouseEvent).shiftKey);
    });
    el.onclick = (e) => {
      const me = e as MouseEvent;
      if (me.shiftKey || me.ctrlKey || me.metaKey) toggle(i, !isSel(it), me.shiftKey);
      void setActive(i);
      list.el.focus({ preventScroll: true });
    };
  }

  function toggle(i: number, on: boolean, range: boolean) {
    const apply = (k: number) => {
      const it = items[k];
      const s = app.selected(it.scan.system);
      on ? s.add(it.g.id) : s.delete(it.g.id);
    };
    if (range && lastClicked >= 0) {
      const [a, b] = lastClicked < i ? [lastClicked, i] : [i, lastClicked];
      for (let k = a; k <= b; k++) apply(k);
    } else apply(i);
    lastClicked = i;
    afterSelectionChange();
  }

  function afterSelectionChange() {
    list.refresh();
    renderFooter();
    renderSidebar();
    app.emit('selection');
    if (onlySelected) rebuild(true);
    if (active) updateInspectorSelButton();
  }

  // teclado: ↑/↓ muda o jogo ativo, espaço marca/desmarca
  list.el.addEventListener('keydown', (e) => {
    if (!items.length) return;
    const idx = active ? items.indexOf(active) : -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, Math.min(items.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)));
      void setActive(next);
      list.scrollToIndex(next);
    } else if (e.key === ' ' && idx >= 0) {
      e.preventDefault();
      toggle(idx, !isSel(items[idx]), e.shiftKey);
    }
  });

  // ---------------------------------------------------------------- inspetor

  function revokePreview() {
    for (const u of previewUrls) URL.revokeObjectURL(u);
    previewUrls = [];
  }

  function inspectorEmpty() {
    revokePreview();
    active = null;
    setChildren(
      inspector,
      h(
        'div',
        { class: 'empty-state' },
        h('div', { class: 'big-icon' }, '🎮'),
        h('b', null, app.base ? 'Clique em um jogo para ver os detalhes' : 'Escolha a pasta base na barra acima'),
        h('p', { class: 'muted small' }, 'Capa, vídeo, logo, sinopse e os arquivos que serão copiados aparecem aqui. Use ↑/↓ para navegar, espaço para marcar e Shift+clique para marcar um intervalo.'),
      ),
    );
  }

  let selBtn: HTMLButtonElement | null = null;
  function updateInspectorSelButton() {
    if (!selBtn || !active) return;
    const sel = isSel(active);
    selBtn.className = sel ? '' : 'primary';
    selBtn.textContent = sel ? '✓ Selecionado · desmarcar' : '+ Selecionar este jogo';
  }

  async function setActive(i: number) {
    const it = items[i];
    if (!it) return;
    active = it;
    list.refresh();
    revokePreview();
    const { g, scan } = it;
    const urls: string[] = [];
    const url = async (rel?: string) => {
      const info = rel ? scan.files.get(rel) : undefined;
      if (!info) return null;
      const u = URL.createObjectURL(new Blob([(await fsb().readBytes(filePathFor(scan, rel!))) as BlobPart], { type: mimeOf(rel!) }));
      urls.push(u);
      return u;
    };
    const [cover, logo, video] = await Promise.all([
      url(g.media.image ?? g.media.boxart ?? g.media.mix ?? g.media.thumbnail),
      url(g.media.marquee ?? g.media.wheel),
      url(g.media.video),
    ]);
    if (active !== it) {
      for (const u of urls) URL.revokeObjectURL(u); // já trocou de jogo
      return;
    }
    revokePreview();
    previewUrls = urls;
    const meta = g.meta?.fields ?? {};
    const choice = app.settings.media;
    const files: [string, string, number, boolean][] = [
      ...g.romFiles.map((r): [string, string, number, boolean] => ['ROM', r, scan.files.get(r)?.size ?? 0, true]),
      ...(Object.entries(g.media) as [MediaField, string][]).map(([f, r]): [string, string, number, boolean] => [f, r, scan.files.get(r)?.size ?? 0, choice[mediaCategory(f)]]),
    ];
    selBtn = h('button', { onclick: () => toggle(items.indexOf(it), !isSel(it), false) }) as HTMLButtonElement;
    updateInspectorSelButton();
    // tamanho em disco por tipo (o que está desligado no rodapé aparece riscado)
    const romBytes = g.romFiles.reduce((a, r) => a + (scan.files.get(r)?.size ?? 0), 0);
    const byCat: Record<string, number> = {};
    for (const [f, r] of Object.entries(g.media) as [MediaField, string][]) {
      const c = mediaCategory(f);
      byCat[c] = (byCat[c] ?? 0) + (scan.files.get(r)?.size ?? 0);
    }
    const catLabel: Record<string, string> = { images: 'Capa', videos: 'Vídeo', marquees: 'Logo', manuals: 'Manual' };
    const m = g.media;
    const mb = (on: boolean, t: string) => h('span', { class: `mb${on ? ' on' : ''}` }, t);
    const xml = gamelistForGames([g], (f) => choice[mediaCategory(f)], app.settings.gamelist.lean);
    setChildren(
      inspector,
      h(
        'div',
        { class: 'ins-head' },
        logo ? h('img', { src: logo, class: 'ins-logo', alt: 'logo' }) : '',
        h('h2', null, g.name),
        h('div', { class: 'ins-file', title: g.romFiles.join('\n') }, g.rel),
        h(
          'div',
          { class: 'ins-tags' },
          h('span', { class: 'badge sys', title: systemMeta(scan.system).displayName }, scan.system),
          mb(!!(m.image || m.thumbnail || m.boxart || m.mix), 'IMG'),
          mb(!!m.video, 'VID'),
          mb(!!(m.marquee || m.wheel), 'WHL'),
          g.target === 'yes' ? h('span', { class: 'badge yes' }, 'já está no alvo') : g.target === 'diff' ? h('span', { class: 'badge err' }, 'no alvo com tamanho diferente') : h('span', { class: 'badge' }, 'não está no alvo'),
        ),
      ),
      h(
        'div',
        { class: 'ins-media' },
        cover ? h('img', { src: cover, class: 'ins-cover', alt: 'capa' }) : h('div', { class: 'noimg' }, 'sem capa'),
        video ? h('video', { src: video, controls: true, muted: true, loop: true, autoplay: true, playsInline: true, class: 'ins-video' }) : '',
      ),
      h(
        'dl',
        { class: 'ins-meta' },
        meta.releasedate ? [h('dt', null, 'Lançamento'), h('dd', null, fmtDate(meta.releasedate))] : [],
        meta.genre ? [h('dt', null, 'Gênero'), h('dd', null, meta.genre)] : [],
        meta.developer ? [h('dt', null, 'Desenvolvedor'), h('dd', null, meta.developer)] : [],
        meta.publisher ? [h('dt', null, 'Distribuidora'), h('dd', null, meta.publisher)] : [],
        meta.players ? [h('dt', null, 'Jogadores'), h('dd', null, meta.players)] : [],
      ),
      h(
        'div',
        { class: 'ins-sizes' },
        h('div', null, h('span', { class: 'muted' }, 'Tamanho total '), h('b', null, fmtBytes(gameCopySize(scan, g, choice)))),
        h(
          'div',
          { class: 'ins-size-parts' },
          h('span', null, `ROM ${fmtBytes(romBytes)}`),
          ...Object.entries(byCat).map(([c, b]) => h('span', { class: choice[c as keyof typeof choice] ? '' : 'off', title: choice[c as keyof typeof choice] ? '' : 'Desligado no rodapé: não será copiado' }, `${catLabel[c] ?? c} ${fmtBytes(b)}`)),
        ),
      ),
      meta.desc ? h('div', { class: 'ins-desc' }, meta.desc) : g.meta ? '' : h('p', { class: 'muted small' }, 'Sem entrada no gamelist.xml: o nome veio do arquivo.'),
      h(
        'details',
        { class: 'ins-files' },
        h('summary', { class: 'ins-files-head' }, h('span', null, `Arquivos (${files.length})`), h('b', null, fmtBytes(gameCopySize(scan, g, choice)))),
        ...files.map(([kind, rel, size, on]) =>
          h(
            'div',
            { class: `frow${on ? '' : ' off'}`, title: on ? rel : `${rel} (tipo de mídia desligado no rodapé)` },
            h('span', { class: 'fk' }, kind),
            h('span', { class: 'fp' }, rel),
            h('span', { class: 'fs' }, fmtBytes(size)),
          ),
        ),
      ),
      h('details', { class: 'ins-files ins-xml' }, h('summary', { class: 'ins-files-head' }, h('span', null, 'Entrada no gamelist.xml'), h('span', { class: 'muted small' }, 'como vai para o alvo')), h('pre', { class: 'xml' }, xmlEntry(xml))),
    );
    inspector.append(h('div', { class: 'ins-actions' }, selBtn));
  }

  function fmtDate(s: string): string {
    const m = /^(\d{4})(\d{2})(\d{2})/.exec(s);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  // ---------------------------------------------------------------- rodapé

  function selectedItems(): Item[] {
    const out: Item[] = [];
    for (const [system, ids] of app.selection) {
      const scan = app.scans.get(system);
      if (!scan) continue;
      for (const id of ids) {
        const g = scan.games[id];
        if (g) out.push({ scan, g });
      }
    }
    return out;
  }

  function renderMediaToggles() {
    const m = app.settings.media;
    const chip = (k: keyof MediaChoice, label: string, title: string) =>
      h(
        'button',
        {
          class: `mchip${m[k] ? ' on' : ''}`,
          title,
          onclick: () => {
            m[k] = !m[k];
            app.saveSettings();
            renderMediaToggles();
            list.refresh();
            renderFooter();
            if (active) void setActive(items.indexOf(active));
          },
        },
        label,
      );
    setChildren(
      fMedia,
      h('span', { class: 'f-label' }, 'Incluir'),
      chip('images', 'IMG', 'Capas e imagens'),
      chip('videos', 'VID', 'Vídeos (ocupam muito espaço)'),
      chip('marquees', 'WHL', 'Logos, wheels e marquees'),
      chip('manuals', 'PDF', 'Manuais'),
    );
  }

  function renderSpaceBody() {
    const sp = app.spaceFor();
    const reserveRow = h('label', null, 'Reserva de segurança (%)', numberInput(app.settings.reservePct, (v) => ((app.settings.reservePct = v), app.saveSettings(), renderFooter()), { min: 0, max: 50, step: 1 }));
    const manualForm = h(
      'div',
      { class: 'popform' },
      h('label', null, 'Capacidade do cartão (GB)', numberInput(sp.capacityGB, (v) => (app.setSpace({ ...app.spaceFor(), capacityGB: v }), renderFooter()), { min: 0, step: 1 })),
      h('label', null, 'Espaço livre agora (GB)', numberInput(sp.freeGB, (v) => (app.setSpace({ ...app.spaceFor(), freeGB: v }), renderFooter()), { min: 0, step: 0.1 })),
      reserveRow,
    );
    if (!app.target) return setChildren(fSpaceBody, h('p', { class: 'muted small' }, 'Escolha a pasta alvo na barra acima para ler o espaço do cartão.'));
    if (app.diskApi === false) {
      return setChildren(
        fSpaceBody,
        h('p', { class: 'warn small' }, '⚠ Não consegui listar os drives. Por enquanto, informe o espaço à mão (obrigatório).'),
        manualForm,
        h('p', { class: 'muted small' }, 'Veja no Explorador: botão direito em F:\\ → Propriedades. Durante a cópia o livre é estimado descontando o que já foi gravado.'),
      );
    }
    const d = app.disk;
    const select = h(
      'select',
      { onchange: (e: Event) => void app.chooseDrive((e.target as HTMLSelectElement).value) },
      h('option', { value: '' }, app.diskBusy ? 'Detectando…' : '— escolha o drive do cartão —'),
      ...app.drives.map((x) =>
        h('option', { value: x.root, selected: d?.root === x.root }, `${x.root}${x.label ? ` ${x.label}` : ''} · ${fmtBytes(x.freeBytes)} livres de ${fmtBytes(x.totalBytes)}`),
      ),
    );
    const s2 = app.space();
    setChildren(
      fSpaceBody,
      h(
        'div',
        { class: 'popform' },
        h('label', null, 'Drive do alvo', select),
        reserveRow,
      ),
      d
        ? h(
            'p',
            { class: 'small' },
            `${d.auto ? '✔ Detectado automaticamente' : '✔ Escolhido por você'}: ${app.driveName(d.root)} · livre ${fmtBytes(d.freeBytes)} de ${fmtBytes(d.totalBytes)} · reserva ${fmtBytes(s2.reserveBytes)} · lido às ${d.at.toLocaleTimeString('pt-BR')}`,
          )
        : h('p', { class: 'warn small' }, app.diskBusy ? 'Procurando o cartão…' : app.diskError || '⚠ Obrigatório: escolha o drive do cartão.'),
      app.diskError && d ? h('p', { class: 'err small' }, app.diskError) : null,
      h(
        'div',
        { class: 'row' },
        h('button', { class: 'small', disabled: app.diskBusy, onclick: () => void app.detectDisk() }, '🔍 Detectar de novo'),
        h('button', { class: 'small', disabled: !d || app.diskBusy, onclick: () => void app.refreshDisk() }, '↻ Reler espaço'),
      ),
      h('p', { class: 'muted small' }, 'A cópia só começa com o espaço conhecido. Antes de cada jogo o livre é relido; se o próximo não couber (respeitando a reserva), a fila pausa.'),
    );
  }

  function renderFooter() {
    const sel = selectedItems();
    const bytes = sel.reduce((s, it) => s + gameCopySize(it.scan, it.g, app.settings.media), 0);
    fCount.textContent = `${sel.length.toLocaleString('pt-BR')} ${sel.length === 1 ? 'jogo selecionado' : 'jogos selecionados'}`;
    fSize.textContent = fmtBytes(bytes);

    const sp = app.space();
    const queued = app.queue.pendingBytes();
    const capacity = sp.totalBytes;
    const free = sp.freeBytes;
    const reserve = sp.reserveBytes;
    const usable = sp.usableBytes;
    const over = sp.known && queued + bytes > usable;
    fSpaceSummary.textContent = sp.known
      ? (over ? `faltam ${fmtBytes(queued + bytes - usable)}` : `${fmtBytes(usable - queued - bytes)} sobrando`) + (app.disk ? ` · ${app.disk.root}` : ' · manual')
      : app.diskBusy
        ? 'detectando…'
        : '⚠ obrigatório ▸';
    fSpaceSummary.className = over || !sp.known ? 'err' : '';
    const pct = (n: number) => (capacity > 0 ? Math.min(100, (n / capacity) * 100) : 0);
    setChildren(
      fSpaceBar,
      capacity > 0
        ? [
            h('i', { class: 'used', style: `width:${pct(capacity - free)}%` }),
            h('i', { class: 'queued', style: `width:${pct(queued)}%` }),
            h('i', { class: `sel${over ? ' over' : ''}`, style: `width:${pct(bytes)}%` }),
            h('i', { class: 'reserve', style: `width:${pct(reserve)}%` }),
          ]
        : [],
    );
    fSpace.title = sp.known ? `Livre ${fmtBytes(free)} · reserva ${fmtBytes(reserve)} · na fila ${fmtBytes(queued)} · seleção ${fmtBytes(bytes)}` : 'Clique para informar o espaço do cartão';

    fClear.disabled = !sel.length;
    fAdd.disabled = !sel.length || !app.target;
    fAdd.textContent = app.settings.move ? 'Mover para a fila →' : 'Adicionar à fila de cópia →';
    fAdd.title = app.target ? '' : 'Escolha a pasta alvo na barra acima';

    const one = systemFilter !== 'all' ? systemFilter : null;
    const presentSel = sel.filter((it) => it.g.target === 'yes' || it.g.target === 'diff').length;
    setChildren(
      fMoreBody,
      h('button', { disabled: !sel.length, onclick: () => ((fMore.open = false), void exportGamelist()) }, '⬇ Baixar gamelist.xml da seleção (dry-run)'),
      h('button', { disabled: !one || !app.target, onclick: () => ((fMore.open = false), void regenerate(one!)), title: one ? '' : 'Escolha um sistema na barra lateral' }, `♻ Recriar gamelist.xml do alvo${one ? ` · ${one}` : ' (escolha um sistema)'}`),
      h('button', { disabled: !one || !app.target || app.mode === 'single', onclick: () => ((fMore.open = false), void copyWholeFolder(one!)), title: 'Copia a pasta como está (ex.: bios), com o gamelist.xml original' }, `📁 Copiar a pasta inteira${one ? ` · ${one}` : ' (escolha um sistema)'} → fila`),
      h('button', { disabled: !one, onclick: () => ((fMore.open = false), void ensureScanned(one!, true)) }, `⟳ Reler pasta da base${one ? ` · ${one}` : ''}`),
      h('button', { disabled: !app.base, onclick: () => ((fMore.open = false), void rereadAll()), title: 'Ignora o cache e lê tudo do disco de novo' }, '⟳ Reler a base inteira (ignorar cache)'),
      h('button', { class: 'danger', disabled: !presentSel, onclick: () => ((fMore.open = false), void removeFromTarget()) }, `🗑 Remover ${presentSel || ''} selecionado(s) do alvo`),
    );
  }

  function clearSelection() {
    app.selection.clear();
    afterSelectionChange();
  }

  // ---------------------------------------------------------------- ações

  function groupBySystem(list: Item[]) {
    const m = new Map<string, Item[]>();
    for (const it of list) {
      if (!m.has(it.scan.system)) m.set(it.scan.system, []);
      m.get(it.scan.system)!.push(it);
    }
    return m;
  }

  async function addToQueue() {
    if (!app.target) return;
    const sel = selectedItems();
    if (!sel.length) return;
    const dry = app.settings.queue.dryRun;
    let added = 0;
    const bySys = groupBySystem(sel);
    for (const [system, group] of bySys) {
      const dst = await app.targetDirFor(system, !dry);
      added += app.queue.add(group.map((it) => planGame(it.scan, it.g, dst, app.settings.media, app.settings.move)));
    }
    app.log(`${added} jogo(s) adicionados à fila (${[...bySys.keys()].join(', ')}).`, 'info');
    toast(`${added} jogo(s) na fila de cópia. Acompanhe na aba 2 (Fila).`, 'ok');
    app.selection.clear();
    afterSelectionChange();
    app.emit('jobs');
  }

  async function exportGamelist() {
    const bySys = groupBySystem(selectedItems());
    const saved: string[] = [];
    try {
      for (const [system, group] of bySys) {
        const xml = gamelistForGames(group.map((it) => it.g), (f) => app.settings.media[mediaCategory(f)], app.settings.gamelist.lean);
        if (await saveTextAs(`gamelist-${system}.xml`, xml)) saved.push(system);
      }
    } catch (e) {
      toast(`Erro ao salvar: ${(e as Error).message}`, 'error');
    }
    if (saved.length) app.log(`gamelist.xml exportado (dry-run): ${saved.join(', ')}.`, 'ok');
  }

  async function copyWholeFolder(system: string) {
    if (!app.base || !app.target) return;
    try {
      const src = await tryGetDir(app.base, system);
      if (!src) throw new Error(`A pasta ${system} não existe na base.`);
      const dst = await app.targetDirFor(system, !app.settings.queue.dryRun);
      setStatus(`Listando ${system} para cópia completa…`);
      const added = app.queue.add([await planFolderCopy(src, dst, system, app.settings.move)]);
      app.log(`Pasta inteira ${system} adicionada à fila.`, 'info');
      toast(added ? `Pasta ${system} inteira na fila de cópia.` : `A pasta ${system} já estava na fila.`, 'ok');
      app.emit('jobs');
    } catch (e) {
      toast(`Erro em ${system}: ${(e as Error).message}`, 'error');
    } finally {
      setStatus('');
    }
  }

  async function regenerate(system: string) {
    const dst = await app.targetDirFor(system, false);
    if (!dst) return toast(`A pasta ${system} não existe no alvo.`, 'error');
    if (!confirm(`Recriar ${system}/gamelist.xml no alvo a partir dos jogos que existem lá?\n\n${app.settings.gamelist.backup ? 'O atual será salvo como gamelist.xml.bak.' : 'Sem backup (opção desligada).'}`)) return;
    try {
      const r = await regenerateDestination(dst, system, app.scans.get(system) ?? null, { ...app.settings.gamelist, dryRun: false }, (m) => setStatus(`${system}: ${m}`));
      app.log(`gamelist.xml recriado em ${system}: ${r.total} jogo(s).`, 'ok');
      toast(`gamelist.xml de ${system} recriado (${r.total} jogos).`, 'ok');
    } catch (e) {
      toast(`Erro: ${(e as Error).message}`, 'error');
    } finally {
      setStatus('');
    }
  }

  async function removeFromTarget() {
    const sel = selectedItems().filter((it) => it.g.target === 'yes' || it.g.target === 'diff');
    if (!sel.length) return;
    if (!confirm(`Apagar ${sel.length} jogo(s) (ROM + mídia) do ALVO?\n\nA base não é alterada. Não dá para desfazer.`)) return;
    for (const [system, group] of groupBySystem(sel)) {
      try {
        const dst = await app.targetDirFor(system, false);
        if (!dst) continue;
        setStatus(`Lendo ${system} no alvo…`);
        const dstScan = await scanSystem(dst, system);
        const byRel = new Map(dstScan.games.map((g) => [g.rel.toLowerCase(), g]));
        const targets = group.map((it) => byRel.get(it.g.rel.toLowerCase())).filter((g): g is Game => !!g);
        const n = await removeFromDestination(dstScan, targets, { ...app.settings.gamelist, dryRun: false }, (m) => app.log(m, 'warn'));
        app.log(`Removidos ${targets.length} jogo(s) (${n} arquivos) de ${system} no alvo.`, 'ok');
        const scan = app.scans.get(system);
        if (scan) await compareWithTarget(scan, dst);
      } catch (e) {
        toast(`Erro em ${system}: ${(e as Error).message}`, 'error');
      }
    }
    setStatus('');
    toast(`${sel.length} jogo(s) removidos do alvo.`, 'ok');
    app.selection.clear();
    afterSelectionChange();
    rebuild(true);
  }

  /** Depois que a fila termina, atualiza o status "no alvo" dos sistemas carregados. */
  async function refreshTargets() {
    for (const [system, scan] of app.scans) await compareWithTarget(scan, await app.targetDirFor(system, false));
    rebuild(true);
  }

  // ---------------------------------------------------------------- API

  function open(system?: string) {
    app.goto(1);
    const avail = systemsAvailable();
    setSystem(system ?? (avail.length === 1 ? avail[0] : 'all'));
    list.el.focus({ preventScroll: true });
  }

  app.on('baseInfo', () => {
    renderSidebar();
    rebuild(false);
  });
  // alvo trocado (ou escolhido depois da leitura): refaz o "no alvo" de tudo que já foi lido
  let lastTarget = app.target?.path ?? '';
  app.on('folders', () => {
    const now = app.target?.path ?? '';
    if (now !== lastTarget) {
      lastTarget = now;
      if (app.scans.size) void refreshTargets();
    }
    renderSidebar();
    inspectorEmpty();
    rebuild(false);
    renderSpaceBody();
  });
  app.on('jobs', () => app.step === 1 && renderFooter());
  app.on('disk', () => (renderSpaceBody(), renderFooter()));
  app.on('queueState', () => app.queue.state === 'finished' && void refreshTargets());
  // modo mover tira arquivos da base: confere de novo os sistemas afetados
  app.on('queueState', () => {
    if (app.queue.state !== 'finished') return;
    const moved = new Set(app.queue.jobs.filter((j) => j.move && j.status === 'verified').map((j) => j.system));
    for (const sys of moved) {
      const sc = app.scans.get(sys);
      if (sc) {
        sc.fromCache = true;
        queueRevalidate(sys);
      }
    }
  });
  app.on('step', () => {
    if (app.step !== 1) return;
    renderFooter();
    if (!scanStatus && !userCancelled && systemFilter === 'all' && app.base) void scanAll();
  });
  app.on('settings', () => app.step === 1 && renderFooter());

  renderFilterRow();
  renderSidebarNow();
  renderMediaToggles();
  renderSpaceBody();
  inspectorEmpty();
  rebuild(false);

  /** a barra de pastas (base/alvo) fica no topo da coluna central */
  function setTop(el: HTMLElement) {
    topSlot.replaceChildren(el);
  }

  return { el: root, open, setTop };
}

/** Só o <game> do XML gerado (sem o cabeçalho e o <gameList>). */
function xmlEntry(xml: string): string {
  const a = xml.search(/<game[\s>]/);
  const b = xml.lastIndexOf('</gameList>');
  if (a < 0) return xml;
  return xml
    .slice(a, b < 0 ? undefined : b)
    .replace(/^\s+$/gm, '')
    .replace(/^(\t|  )/gm, '')
    .trim();
}

/** Tipo do arquivo para a prévia (o WebView precisa dele para tocar vídeo). */
function mimeOf(rel: string): string {
  const ext = rel.slice(rel.lastIndexOf('.') + 1).toLowerCase();
  const map: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo', pdf: 'application/pdf' };
  return map[ext] ?? 'application/octet-stream';
}

/** Um só Collator: localeCompare com opções cria um a cada comparação (lento com 25 mil jogos). */
const NAME_COLLATOR = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
