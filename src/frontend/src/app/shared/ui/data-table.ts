import {
  Directive,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
} from '@angular/core';
import { I18n } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { installDrawerHandle } from './base-drawer';

type Pin = 'left' | 'right' | '';
interface Column {
  position: number;
  hidden: boolean;
  pin: Pin;
  width: number;
}
const ignored =
  'button, a, input, select, textarea, label, summary, [contenteditable], [data-no-preview]';

@Directive({ selector: 'table[appDataTable]', exportAs: 'appDataTable' })
export class DataTable {
  readonly appDataTable = input.required<string>();
  readonly customPreview = input(false);
  readonly columnToolbarTarget = input<HTMLElement>();
  readonly rowPreview = output<number>();
  private readonly table: HTMLTableElement = inject(ElementRef).nativeElement;
  private readonly i18n = inject(I18n);
  private readonly session = inject(Session);
  private readonly destroy = inject(DestroyRef);
  private readonly drawer = document.createElement('dialog');
  private readonly tools = document.createElement('dialog');
  private readonly menu = document.createElement('div');
  private readonly toolbar = document.createElement('div');
  private readonly filters = new Map<number, { query: string; values: Set<string> }>();
  private readonly initializedHeaders = new WeakSet<HTMLTableCellElement>();
  private columns: Column[] = [];
  private sort: { index: number; descending: boolean } | null = null;
  private frame = 0;
  private dragging = -1;

  constructor() {
    afterNextRender(() => this.install());
  }

  private get key() {
    return 'helpdesk.table.' + (this.session.account()?.id ?? 'demo') + '.' + this.appDataTable();
  }

  private headers() {
    return [...(this.table.tHead?.rows[0]?.cells ?? [])];
  }

  private title(header: HTMLTableCellElement) {
    return header.textContent?.trim() ?? '';
  }

  private locked(headers: HTMLTableCellElement[], index: number) {
    const header = headers[index];
    return (
      header.matches('.selection-cell') ||
      !!header.querySelector('input[type=checkbox]') ||
      index === headers.findIndex((item) => !item.querySelector('input[type=checkbox]')) ||
      [this.i18n.text('actions'), this.i18n.text('view_action')].includes(this.title(header))
    );
  }

  private button(key: string, click: () => void, className = 'secondary') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = this.i18n.text(key);
    button.addEventListener('click', click);
    return button;
  }

  private dialogHeader(dialog: HTMLDialogElement, title: string) {
    const header = document.createElement('header');
    header.className = 'drawer-header';
    const heading = document.createElement('h2');
    heading.textContent = title;
    const close = this.button('close', () => dialog.close(), 'icon-button');
    close.textContent = '×';
    close.setAttribute('aria-label', this.i18n.text('close'));
    header.append(heading, close);
    dialog.setAttribute('aria-label', title);
    dialog.replaceChildren(header);
    installDrawerHandle(dialog, this.i18n.text('drawer_resize'));
  }

  private install() {
    if (!this.table.tHead) return;
    const scroll = this.table.closest('.table-scroll') ?? this.table.parentElement;
    if (!scroll) return;
    this.table.classList.add('configurable-table');
    this.toolbar.className = 'table-column-toolbar';
    const customize = this.button('table_customize_columns', () => this.openTools());
    const icon = document.createElement('i');
    icon.className = 'bi bi-gear';
    icon.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.className = 'table-column-label';
    label.textContent = this.i18n.text('table_customize_columns');
    customize.title = label.textContent;
    customize.setAttribute('aria-label', label.textContent);
    customize.replaceChildren(icon, ' ', label);
    this.toolbar.append(customize);
    const commands =
      this.columnToolbarTarget() ??
      scroll.parentElement?.querySelector(':scope > .table-command-strip .toolbar-actions');
    if (commands) commands.append(this.toolbar);
    else scroll.before(this.toolbar);
    this.tools.className = 'right-drawer column-drawer';
    this.drawer.className = 'right-drawer row-preview-drawer';
    this.menu.popover = 'auto';
    this.menu.className = 'column-context-menu';
    document.body.append(this.drawer, this.tools, this.menu);
    for (const dialog of [this.drawer, this.tools]) {
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog && event.clientX < dialog.getBoundingClientRect().left)
          dialog.close();
      });
    }

    const listener = new AbortController();
    const opts = { signal: listener.signal };
    this.table.addEventListener(
      'contextmenu',
      (event) => {
        const header = (event.target as Element).closest<HTMLTableCellElement>('thead th');
        if (!header || header.querySelector('input[type=checkbox]')) return;
        event.preventDefault();
        this.openMenu(header.cellIndex, event.clientX, event.clientY);
      },
      opts,
    );
    this.table.addEventListener(
      'keydown',
      (event) => {
        const header = (event.target as Element).closest<HTMLTableCellElement>('thead th');
        if (header && (event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey))) {
          event.preventDefault();
          const rect = header.getBoundingClientRect();
          this.openMenu(header.cellIndex, rect.left, rect.bottom);
        } else if (event.key === 'Enter' && (event.target as Element).matches('tbody tr')) {
          this.openRow(event.target as HTMLTableRowElement);
        }
      },
      opts,
    );
    this.table.addEventListener(
      'click',
      (event) => {
        if (this.customPreview() || (event.target as Element).closest(ignored)) return;
        const row = (event.target as Element).closest<HTMLTableRowElement>('tbody tr');
        if (row) this.openRow(row);
      },
      opts,
    );

    const observer = new MutationObserver(() => this.schedule());
    observer.observe(this.table, { childList: true, subtree: true, characterData: true });
    const resize = new ResizeObserver(() => this.updatePinOffsets());
    resize.observe(this.table);
    this.destroy.onDestroy(() => {
      listener.abort();
      observer.disconnect();
      resize.disconnect();
      cancelAnimationFrame(this.frame);
      this.toolbar.remove();
      this.tools.remove();
      this.drawer.remove();
      this.menu.remove();
    });
    this.read();
    this.apply();
  }

  private read() {
    let stored: Partial<Column>[] = [];
    try {
      const source: unknown = JSON.parse(localStorage.getItem(this.key) ?? '[]');
      if (Array.isArray(source)) stored = source;
    } catch {
      /* Default to the current header layout. */
    }
    this.columns = this.headers().map((_, index) => {
      const item = stored[index];
      return {
        position: typeof item?.position === 'number' ? item.position : index,
        hidden: item?.hidden === true,
        pin: item?.pin === 'left' || item?.pin === 'right' ? item.pin : '',
        width:
          typeof item?.width === 'number' && item.width > 0
            ? Math.max(88, Math.min(720, item.width))
            : 0,
      };
    });
  }

  private store() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.columns));
    } catch {
      /* Keep session preferences. */
    }
    this.apply();
  }

  private order(pinned = true) {
    const rank = (pin: Pin) => (pin === 'left' ? -1 : pin === 'right' ? 1 : 0);
    return this.columns
      .map((_, index) => index)
      .sort(
        (a, b) =>
          (pinned ? rank(this.columns[a].pin) - rank(this.columns[b].pin) : 0) ||
          this.columns[a].position - this.columns[b].position,
      );
  }

  private move(from: number, to: number, finalPin?: Pin) {
    if (from < 0 || from === to) return;
    const order = this.order();
    const at = order.indexOf(to);
    order.splice(order.indexOf(from), 1);
    order.splice(at, 0, from);
    if (finalPin !== undefined) this.columns[from].pin = finalPin;
    order.forEach((index, position) => (this.columns[index].position = position));
    this.store();
  }

  private schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.headers().length !== this.columns.length) this.read();
      this.apply();
    });
  }

  private bindHeader(header: HTMLTableCellElement, index: number) {
    if (this.initializedHeaders.has(header)) return;
    this.initializedHeaders.add(header);
    if (header.querySelector('input[type=checkbox]')) return;
    header.tabIndex = 0;
    this.makeDraggable(header, index);
    const grip = document.createElement('span');
    grip.className = 'column-resize';
    grip.draggable = false;
    grip.setAttribute('aria-hidden', 'true');
    grip.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      event.stopPropagation();
      event.preventDefault();
      const start = event.clientX;
      const width = header.getBoundingClientRect().width;
      grip.setPointerCapture(event.pointerId);
      const drag = (next: PointerEvent) => {
        this.columns[index].width = Math.min(720, Math.max(88, width + next.clientX - start));
        this.apply();
      };
      grip.addEventListener('pointermove', drag);
      grip.addEventListener(
        'lostpointercapture',
        () => {
          grip.removeEventListener('pointermove', drag);
          this.store();
        },
        { once: true },
      );
    });
    header.append(grip);
  }

  private makeDraggable(element: HTMLElement, index: number, panel = false) {
    element.draggable = true;
    element.addEventListener('dragstart', (event) => {
      if ((event.target as Element).closest('input, button')) return;
      this.dragging = index;
      event.dataTransfer?.setData('application/x-helpdesk-column', String(index));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    });
    element.addEventListener('dragover', (event) => {
      if (this.dragging >= 0) event.preventDefault();
    });
    element.addEventListener('drop', (event) => {
      if (this.dragging < 0) return;
      event.preventDefault();
      this.move(this.dragging, index, this.columns[index].pin);
      this.dragging = -1;
      if (panel) this.drawTools();
    });
    element.addEventListener('dragend', () => (this.dragging = -1));
  }

  private apply() {
    const headers = this.headers();
    const order = this.order().filter(
      (index) => !this.columns[index].hidden || this.locked(headers, index),
    );
    const minimum = (index: number) =>
      headers[index].querySelector('input[type=checkbox]')
        ? 44
        : Number(headers[index].dataset['columnMin']) || 116;
    const columnWidth = (index: number) => {
      const width = this.columns[index].width;
      return headers[index].hasAttribute('data-column-floor')
        ? Math.max(width, minimum(index))
        : width || minimum(index);
    };
    const positions = new Map(order.map((index, position) => [index, position + 1]));
    this.table.style.setProperty(
      '--columns',
      order
        .map((index) => {
          if (headers[index].querySelector('input[type=checkbox]')) return '44px';
          const width = this.columns[index].width;
          const first =
            index === order.find((item) => !headers[item].querySelector('input[type=checkbox]'));
          const weight = Number(headers[index].dataset['columnWeight']) || (first ? 1.45 : 1);
          return `minmax(${columnWidth(index)}px, ${width ? width / 116 : weight}fr)`;
        })
        .join(' '),
    );
    this.table.style.setProperty(
      '--table-min',
      order.reduce((total, index) => total + columnWidth(index), 0) + 'px',
    );
    headers.forEach((header, index) => {
      this.bindHeader(header, index);
      header.setAttribute(
        'aria-sort',
        this.sort?.index === index ? (this.sort.descending ? 'descending' : 'ascending') : 'none',
      );
    });
    const collator = new Intl.Collator(this.i18n.language(), {
      sensitivity: 'base',
      numeric: true,
    });
    for (const section of [...this.table.tBodies, this.table.tHead, this.table.tFoot]) {
      if (!section) continue;
      const rows = [...section.rows];
      if (section.tagName === 'TBODY' && this.sort) {
        const { index, descending } = this.sort;
        rows.sort(
          (a, b) =>
            (descending ? -1 : 1) *
            collator.compare(this.cellText(a.cells[index]), this.cellText(b.cells[index])),
        );
      }
      rows.forEach((row, rank) => {
        row.style.order = String(rank);
        if (row.cells.length !== headers.length) return;
        if (section.tagName === 'TBODY') {
          row.hidden = [...this.filters].some(([index, filter]) => {
            const value = this.cellText(row.cells[index]);
            return (
              !this.normalize(value).includes(this.normalize(filter.query)) ||
              (filter.values.size > 0 && !filter.values.has(value))
            );
          });
          if (!this.customPreview()) row.tabIndex = 0;
        }
        [...row.cells].forEach((cell, index) => {
          const position = positions.get(index);
          cell.hidden = position === undefined;
          cell.style.gridColumn = String(position ?? 'auto');
          cell.style.gridRow = '1';
          cell.dataset['columnPin'] = this.columns[index].pin;
        });
      });
    }
    this.updatePinOffsets();
  }

  private updatePinOffsets() {
    const headers = this.headers();
    for (const direction of ['left', 'right'] as const) {
      const order = this.order().filter(
        (index) => this.columns[index].pin === direction && !headers[index]?.hidden,
      );
      if (direction === 'right') order.reverse();
      let offset = 0;
      for (const index of order) {
        for (const row of this.table.rows) {
          if (row.cells.length !== headers.length) continue;
          row.cells[index].style.setProperty('--pin-offset', offset + 'px');
        }
        offset += headers[index].getBoundingClientRect().width;
      }
    }
  }

  private normalize(text: string) {
    return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
  }

  private cellText(cell?: HTMLTableCellElement) {
    return cell?.textContent?.trim().replace(/\s+/g, ' ') ?? '';
  }

  private openTools() {
    this.drawTools();
    this.tools.showModal();
  }

  private drawTools() {
    this.dialogHeader(this.tools, this.i18n.text('table_customize_columns'));
    const list = document.createElement('div');
    list.className = 'drawer-body column-config-list';
    const headers = this.headers();
    for (const index of this.order()) {
      if (!this.title(headers[index])) continue;
      const row = document.createElement('div');
      row.className = 'column-config-row';
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.disabled = this.locked(headers, index);
      check.checked = !this.columns[index].hidden || check.disabled;
      check.addEventListener('change', () => {
        this.columns[index].hidden = !check.checked;
        this.store();
      });
      const label = document.createElement('label');
      label.append(check, this.title(headers[index]));
      row.append(label);
      this.makeDraggable(row, index, true);
      for (const [direction, step] of [
        ['table_column_up', -1],
        ['table_column_down', 1],
      ] as const) {
        const order = this.order().filter((value) => this.title(headers[value]));
        const neighbor = order[order.indexOf(index) + step];
        const button = this.button(
          direction,
          () => {
            this.move(index, neighbor, this.columns[neighbor].pin);
            this.drawTools();
          },
          'icon-button',
        );
        button.disabled = neighbor === undefined;
        button.setAttribute(
          'aria-label',
          this.i18n.text(direction) + ' ' + this.title(headers[index]),
        );
        button.textContent = step === -1 ? '↑' : '↓';
        row.append(button);
      }
      list.append(row);
    }
    const footer = document.createElement('footer');
    footer.className = 'drawer-footer';
    footer.append(
      this.button('table_restore_columns', () => {
        try {
          localStorage.removeItem(this.key);
        } catch {
          /* Apply defaults for this session. */
        }
        this.filters.clear();
        this.sort = null;
        this.read();
        this.apply();
        this.drawTools();
      }),
    );
    this.tools.append(list, footer);
  }

  private openMenu(index: number, x: number, y: number) {
    const column = this.columns[index];
    const current = this.filters.get(index) ?? { query: '', values: new Set<string>() };
    const columnValues = [
      ...new Set(
        [...this.table.tBodies].flatMap((body) =>
          [...body.rows]
            .filter((row) => row.cells.length === this.headers().length)
            .map((row) => this.cellText(row.cells[index])),
        ),
      ),
    ].sort(new Intl.Collator(this.i18n.language(), { numeric: true }).compare);
    const sortLabel = () =>
      this.sort?.index === index && !this.sort.descending ? 'table_sort_desc' : 'table_sort_asc';
    const pinLabel = () =>
      column.pin === ''
        ? 'table_pin_left'
        : column.pin === 'left'
          ? 'table_pin_right'
          : 'table_unpin';
    const sort = this.button(
      sortLabel(),
      () => {
        this.sort = { index, descending: this.sort?.index === index && !this.sort.descending };
        sort.textContent = this.i18n.text(sortLabel());
        this.apply();
      },
      'text-button',
    );
    const pinText = () =>
      (column.pin === '' ? '← ' : column.pin === 'left' ? '→ ' : '× ') + this.i18n.text(pinLabel());
    const pin = this.button(
      pinLabel(),
      () => {
        column.pin = column.pin === '' ? 'left' : column.pin === 'left' ? 'right' : '';
        pin.textContent = pinText();
        this.store();
      },
      'text-button',
    );
    pin.textContent = pinText();
    const filter = document.createElement('input');
    filter.type = 'search';
    filter.value = current.query;
    filter.placeholder = this.i18n.text('table_filter_column');
    filter.setAttribute('aria-label', filter.placeholder);
    const suggestions = document.createElement('div');
    suggestions.className = 'column-filter-values';
    const applyFilter = () => {
      if (current.query || current.values.size) this.filters.set(index, current);
      else this.filters.delete(index);
      this.apply();
    };
    const drawValues = () => {
      const term = this.normalize(filter.value.trim());
      suggestions.replaceChildren(
        ...columnValues
          .filter((value) => this.normalize(value).includes(term))
          .map((value) => {
            const label = document.createElement('label');
            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.checked = current.values.has(value);
            checkbox.addEventListener('change', () => {
              if (checkbox.checked) current.values.add(value);
              else current.values.delete(value);
              applyFilter();
            });
            const suggestion = document.createElement('button');
            suggestion.type = 'button';
            suggestion.className = 'text-button';
            suggestion.textContent = value || '—';
            suggestion.addEventListener('click', () => {
              filter.value = value;
              filter.dispatchEvent(new Event('input'));
              filter.focus();
            });
            label.append(checkbox, suggestion);
            checkbox.setAttribute('aria-label', value || '—');
            return label;
          }),
      );
    };
    filter.addEventListener('input', () => {
      current.query = filter.value.trim();
      drawValues();
      applyFilter();
    });
    const hide = this.button(
      'table_hide_column',
      () => {
        column.hidden = true;
        this.store();
        this.menu.hidePopover();
      },
      'text-button',
    );
    hide.disabled = this.locked(this.headers(), index);
    const clear = this.button(
      'table_clear_filter_sort',
      () => {
        this.sort = null;
        this.filters.clear();
        this.apply();
        this.menu.hidePopover();
      },
      'text-button',
    );
    drawValues();
    this.menu.replaceChildren(sort, filter, suggestions, pin, hide, clear);
    if (!this.menu.matches(':popover-open')) this.menu.showPopover();
    const pos = this.menu.getBoundingClientRect();
    this.menu.style.left = Math.max(0, Math.min(innerWidth - pos.width, x)) + 'px';
    this.menu.style.top = Math.max(0, Math.min(innerHeight - pos.height, y)) + 'px';
  }

  openRow(row: HTMLTableRowElement) {
    if (this.customPreview() || row.cells.length !== this.headers().length) return;
    if (row.dataset['rowId']) {
      this.rowPreview.emit(Number(row.dataset['rowId']));
      return;
    }
    const headers = this.headers();
    const index = headers.findIndex((header) => !header.querySelector('input[type=checkbox]'));
    const title = this.cellText(row.cells[index]);
    if (!title) return;
    this.dialogHeader(this.drawer, title);
    const content = document.createElement('dl');
    content.className = 'drawer-body drawer-highlights';
    for (const column of this.order()) {
      const label = this.title(headers[column]);
      if (!label || column === index || label === this.i18n.text('actions')) continue;
      const block = document.createElement('div');
      const name = document.createElement('dt');
      const value = document.createElement('dd');
      name.textContent = label;
      value.textContent = this.cellText(row.cells[column]) || '—';
      block.append(name, value);
      content.append(block);
    }
    const footer = document.createElement('footer');
    footer.className = 'drawer-footer';
    const link = row.querySelector<HTMLElement>(
      '.row-menu-trigger:not([disabled]), a:not([popover] a)',
    );
    if (link)
      footer.append(
        this.button('actions', () => {
          this.drawer.close();
          link.click();
        }),
      );
    this.drawer.append(content, footer);
    this.drawer.showModal();
  }
}
