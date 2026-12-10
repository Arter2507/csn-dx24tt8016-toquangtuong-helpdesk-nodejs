import {
  AfterViewInit,
  afterEveryRender,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { I18n } from '../../core/i18n/i18n';

const normalize = (text: string) =>
  text.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

let nextId = 0;

@Directive({ selector: 'select[appCustomSelect]' })
export class CustomSelect implements AfterViewInit {
  readonly menuMinWidth = input(170);
  readonly menuClass = input('');
  readonly selectedLabel = input('');
  readonly remoteSearch = input(false);
  readonly selectSearch = output<string>();
  private readonly select = inject(ElementRef<HTMLSelectElement>).nativeElement;
  private readonly destroy = inject(DestroyRef);
  private readonly i18n = inject(I18n);
  private update?: () => void;

  constructor() {
    afterEveryRender(() => this.update?.());
  }

  ngAfterViewInit() {
    const select = this.select;
    if (select.multiple || !('showPopover' in HTMLElement.prototype)) return;
    const trigger = document.createElement('button');
    const panel = document.createElement('div');
    const search = document.createElement('input');
    const options = document.createElement('div');
    const empty = document.createElement('p');
    const value = document.createElement('span');
    const arrow = document.createElement('i');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger field-trigger';
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-expanded', 'false');
    arrow.className = 'bi bi-chevron-down';
    arrow.setAttribute('aria-hidden', 'true');
    trigger.append(value, arrow);
    panel.id = 'custom-select-' + ++nextId;
    panel.className = 'dropdown-menu-surface custom-select-panel';
    if (this.menuClass()) panel.classList.add(this.menuClass());
    if (this.menuMinWidth() > 170) panel.classList.add('custom-select-nowrap');
    panel.popover = 'auto';
    panel.setAttribute('role', 'dialog');
    trigger.setAttribute('popovertarget', panel.id);
    trigger.setAttribute('aria-controls', panel.id);
    search.type = 'search';
    options.className = 'custom-select-options';
    empty.className = 'muted custom-select-empty';
    panel.append(search, options, empty);
    select.after(trigger, panel);
    select.classList.add('native-select-source');
    const events = new AbortController();
    const on = { signal: events.signal };
    const label = () =>
      select.getAttribute('aria-label') ??
      Array.from(select.labels ?? [], (node: HTMLLabelElement) =>
        Array.from(node.childNodes)
          .filter((part) => part !== trigger && part !== panel && part !== select)
          .map((part: ChildNode) => part.textContent?.trim())
          .filter(Boolean)
          .join(' '),
      )
        .join(' ')
        .trim();
    const sync = () => {
      const selected = this.selectedLabel() || (select.selectedOptions[0]?.label ?? '—');
      if (value.textContent !== selected) value.textContent = selected;
      if (this.selectedLabel()) trigger.title = selected;
      trigger.disabled = select.matches(':disabled');
      const name = label();
      trigger.setAttribute('aria-label', [name, value.textContent].filter(Boolean).join(' · '));
      panel.setAttribute('aria-label', name || value.textContent);
    };
    this.update = sync;

    const render = () => {
      const term = normalize(search.value.trim());
      options.replaceChildren();
      const groups = new Map<HTMLOptGroupElement, HTMLDivElement>();
      for (const option of select.options) {
        if (option.hidden || (!this.remoteSearch() && !normalize(option.label).includes(term)))
          continue;
        const group = option.closest('optgroup');
        let target = options;
        if (group) {
          let body = groups.get(group);
          if (!body) {
            const section = document.createElement('div');
            const heading = document.createElement('p');
            section.className = 'custom-select-group';
            section.setAttribute('role', 'group');
            section.setAttribute('aria-label', group.label);
            heading.className = 'custom-select-group-title';
            heading.textContent = group.label;
            heading.setAttribute('aria-hidden', 'true');
            body = document.createElement('div');
            if (group.hasAttribute('data-option-grid')) body.className = 'custom-select-option-grid';
            section.append(heading, body);
            options.append(section);
            groups.set(group, body);
          }
          target = body;
        }
        const button = document.createElement('button');
        button.type = 'button';
        if (option.index === 0 && option.value.endsWith('null')) button.dataset['empty'] = '';
        button.className = 'dropdown-menu-option';
        button.textContent = option.label;
        button.disabled = option.disabled || (group?.disabled ?? false);
        button.setAttribute('aria-pressed', String(option.selected));
        button.onclick = () => {
          select.selectedIndex = option.index;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          panel.hidePopover();
          sync();
          trigger.focus();
        };
        target.append(button);
      }
      empty.hidden = options.childElementCount !== 0;
      empty.textContent = this.i18n.text('no_matching_results');
    };
    const position = () => {
      if (!panel.matches(':popover-open')) return;
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(Math.max(rect.width, this.menuMinWidth()), innerWidth - 16);
      panel.style.inlineSize = width + 'px';
      panel.style.left = Math.max(8, Math.min(rect.left, innerWidth - width - 8)) + 'px';
      const below = innerHeight - rect.bottom - 12;
      const above = rect.top - 12;
      const opensUp = below < 210 && above > below;
      panel.style.maxBlockSize = Math.max(48, Math.min(360, opensUp ? above : below)) + 'px';
      panel.style.top = opensUp ? 'auto' : rect.bottom + 4 + 'px';
      panel.style.bottom = opensUp ? innerHeight - rect.top + 4 + 'px' : 'auto';
    };
    const observer = new MutationObserver(() => {
      sync();
      if (panel.matches(':popover-open')) render();
    });
    observer.observe(select, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });

    panel.addEventListener(
      'toggle',
      () => {
        const open = panel.matches(':popover-open');
        trigger.setAttribute('aria-expanded', String(open));
        if (!open) return;
        search.value = '';
        search.hidden =
          !this.remoteSearch() &&
          select.options.length < 8 &&
          !select.hasAttribute('data-searchable');
        if (this.remoteSearch()) this.selectSearch.emit('');
        search.setAttribute('aria-label', this.i18n.text('search'));
        search.placeholder = this.i18n.text('search');
        render();
        position();
        if (search.hidden)
          (
            options.querySelector<HTMLButtonElement>('button[aria-pressed=true]:enabled') ??
            options.querySelector<HTMLButtonElement>('button:enabled')
          )?.focus();
        else search.focus();
      },
      on,
    );
    trigger.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'ArrowDown' && !panel.matches(':popover-open')) {
          event.preventDefault();
          panel.showPopover({ source: trigger });
        }
      },
      on,
    );
    search.addEventListener(
      'input',
      () => {
        if (this.remoteSearch()) this.selectSearch.emit(search.value);
        else render();
      },
      on,
    );
    search.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          options.querySelector<HTMLButtonElement>('button:not([data-empty]):enabled')?.click();
        }
      },
      on,
    );
    panel.addEventListener(
      'keydown',
      (event) => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        const items = Array.from(options.querySelectorAll<HTMLButtonElement>('button:enabled'));
        if (!items.length) return;
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        const target = current + (event.key === 'ArrowDown' ? 1 : -1);
        items[Math.max(0, Math.min(items.length - 1, target))]?.focus();
        event.preventDefault();
      },
      on,
    );
    window.addEventListener('resize', position, on);
    window.addEventListener(
      'scroll',
      (event) => {
        if (!(event.target instanceof Node) || !panel.contains(event.target)) position();
      },
      { ...on, capture: true },
    );
    select.addEventListener('change', sync, on);
    sync();
    this.destroy.onDestroy(() => {
      observer.disconnect();
      events.abort();
      trigger.remove();
      panel.remove();
    });
  }
}
