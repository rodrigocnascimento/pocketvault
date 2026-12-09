// Log em "dock" no rodapé da janela, visível nas duas abas. Minimiza para uma linha
// com a última mensagem; o estado (aberto/minimizado) fica salvo.

import type { App } from './app';
import { h } from './dom';

const KEY = 'pocketvault:logdock:open';

export function logDock(app: App): HTMLElement {
  let open = localStorage.getItem(KEY) === '1';
  const last = h('span', { class: 'ld-last' });
  const count = h('span', { class: 'ld-count' });
  const chevron = h('span', { class: 'ld-chev' });
  const head = h('button', { class: 'ld-head', title: 'Mostrar ou esconder o log' }, chevron, h('b', null, 'Log'), count, last);
  const box = h('div', { class: 'log ld-body' });
  const el = h('section', { class: 'logdock' }, head, box);

  head.addEventListener('click', () => {
    open = !open;
    localStorage.setItem(KEY, open ? '1' : '0');
    render();
    if (open) box.scrollTop = box.scrollHeight;
  });

  function render() {
    el.classList.toggle('open', open);
    chevron.textContent = open ? '▾' : '▸';
    const errors = app.logs.filter((l) => l.level === 'error').length;
    count.textContent = `${app.logs.length}${errors ? ` · ${errors} erro${errors > 1 ? 's' : ''}` : ''}`;
    count.className = `ld-count${errors ? ' has-err' : ''}`;
    const l = app.logs[app.logs.length - 1];
    last.textContent = open || !l ? '' : `${l.t.toLocaleTimeString('pt-BR')}  ${l.msg}`;
    last.className = `ld-last ${l?.level ?? ''}`;
  }

  let rendered = 0;
  function append() {
    if (rendered > app.logs.length) {
      box.innerHTML = '';
      rendered = 0;
    }
    const stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 20;
    for (; rendered < app.logs.length; rendered++) {
      const l = app.logs[rendered];
      box.appendChild(h('div', { class: `l ${l.level}` }, h('span', { class: 'ts' }, l.t.toLocaleTimeString('pt-BR')), l.msg));
    }
    while (box.childElementCount > 1000) box.firstChild!.remove();
    if (stick) box.scrollTop = box.scrollHeight;
    render();
  }

  app.on('log', append);
  append();
  return el;
}
