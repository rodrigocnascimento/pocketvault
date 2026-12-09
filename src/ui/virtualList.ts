// Lista virtualizada de altura fixa: renderiza só as linhas visíveis (aguenta 25k+ itens).

export interface VirtualListOptions<T> {
  rowHeight: number;
  renderRow: (item: T, index: number, el: HTMLElement) => void;
  overscan?: number;
  className?: string;
}

export class VirtualList<T> {
  readonly el: HTMLDivElement;
  private spacer: HTMLDivElement;
  private items: T[] = [];
  private pool = new Map<number, HTMLElement>();
  private raf = 0;

  constructor(private opts: VirtualListOptions<T>) {
    this.el = document.createElement('div');
    this.el.className = `vlist ${opts.className ?? ''}`;
    this.spacer = document.createElement('div');
    this.spacer.className = 'vlist-spacer';
    this.el.appendChild(this.spacer);
    this.el.addEventListener('scroll', () => this.schedule());
    new ResizeObserver(() => this.schedule()).observe(this.el);
  }

  setItems(items: T[], keepScroll = true) {
    this.items = items;
    if (!keepScroll) this.el.scrollTop = 0;
    this.spacer.style.height = `${items.length * this.opts.rowHeight}px`;
    this.refresh();
  }

  /** Redesenha todas as linhas visíveis (ex.: seleção mudou). */
  refresh() {
    for (const el of this.pool.values()) el.remove();
    this.pool.clear();
    this.render();
  }

  scrollToIndex(i: number) {
    const top = i * this.opts.rowHeight;
    if (top < this.el.scrollTop || top > this.el.scrollTop + this.el.clientHeight - this.opts.rowHeight) {
      this.el.scrollTop = top - this.el.clientHeight / 2;
    }
  }

  private schedule() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.render();
    });
  }

  private render() {
    const { rowHeight } = this.opts;
    const overscan = this.opts.overscan ?? 8;
    const start = Math.max(0, Math.floor(this.el.scrollTop / rowHeight) - overscan);
    const end = Math.min(this.items.length, Math.ceil((this.el.scrollTop + this.el.clientHeight) / rowHeight) + overscan);
    for (const [i, el] of this.pool) {
      if (i < start || i >= end) {
        el.remove();
        this.pool.delete(i);
      }
    }
    for (let i = start; i < end; i++) {
      if (this.pool.has(i)) continue;
      const row = document.createElement('div');
      row.className = 'vrow';
      row.style.transform = `translateY(${i * rowHeight}px)`;
      row.style.height = `${rowHeight}px`;
      this.opts.renderRow(this.items[i], i, row);
      this.el.appendChild(row);
      this.pool.set(i, row);
    }
  }
}
