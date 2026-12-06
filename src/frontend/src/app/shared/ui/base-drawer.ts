import { AfterViewInit, Directive, ElementRef, inject, input } from '@angular/core';
import { ConfirmDialogs } from './confirm-modal';
import { I18n } from '../../core/i18n/i18n';

export function installDrawerHandle(dialog: HTMLDialogElement, i18n: I18n) {
  const minimum = 640;
  const key = 'support.drawer.' + (dialog.className.split(/\s+/).find(name => name !== 'right-drawer') ?? 'default');
  const handle = document.createElement('button');
  const toggle = document.createElement('button');
  handle.type = toggle.type = 'button';
  handle.className = 'drawer-resize';
  handle.setAttribute('aria-label', i18n.text('drawer_resize'));
  toggle.className = 'icon-button drawer-fullscreen';
  const icon = document.createElement('i');
  icon.className = 'bi bi-arrows-fullscreen';
  icon.setAttribute('aria-hidden', 'true');
  toggle.append(icon);
  const storage = () => {
    try { return Number(localStorage.getItem(key)); } catch { return 0; }
  };
  const max = () => document.documentElement.clientWidth;
  const updateToggle = (full: boolean) => {
    const label = i18n.text(full ? 'drawer_restore' : 'drawer_fullscreen');
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('aria-pressed', String(full));
    toggle.title = label;
    icon.className = full ? 'bi bi-fullscreen-exit' : 'bi bi-arrows-fullscreen';
  };
  const resize = (width: number, persist = false) => {
    const next = Math.round(Math.min(max(), Math.max(minimum, width)));
    dialog.style.setProperty('--drawer-width', (next === max() ? '100vw' : next + 'px'));
    if (persist && next < max()) {
      try { localStorage.setItem(key, String(next)); } catch { /* The drawer still resizes. */ }
    }
    updateToggle(next === max());
  };
  const restore = () => {
    const stored = storage();
    if (stored >= minimum && stored < max()) resize(stored);
    else {
      dialog.style.removeProperty('--drawer-width');
      updateToggle(dialog.open && dialog.offsetWidth >= max());
    }
  };
  const attachToggle = () => {
    const header = dialog.querySelector('.drawer-header');
    if (!header) return;
    const close = [...header.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === i18n.text('close'));
    if (close) close.before(toggle);
    else header.append(toggle);
  };
  dialog.addEventListener('toggle', () => {
    if (!dialog.open) return;
    attachToggle();
    updateToggle(dialog.offsetWidth >= max());
  });
  toggle.addEventListener('click', () => {
    if (toggle.getAttribute('aria-pressed') === 'true') {
      restore();
      if (dialog.offsetWidth >= max()) resize(minimum, true);
    } else {
      const previous = dialog.getBoundingClientRect().width;
      if (previous < max()) resize(previous, true);
      resize(max());
    }
  });
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || max() <= minimum) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const origin = event.clientX;
    const width = dialog.getBoundingClientRect().width;
    const move = (next: PointerEvent) => resize(width + origin - next.clientX);
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', () => {
      handle.removeEventListener('pointermove', move);
      resize(dialog.getBoundingClientRect().width, true);
    }, { once: true });
  });
  handle.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const width = dialog.getBoundingClientRect().width;
    resize(event.key === 'Home' ? minimum : event.key === 'End' ? max() :
      width + (event.key === 'ArrowLeft' ? 24 : -24), true);
  });
  restore();
  attachToggle();
  dialog.append(handle);
}

@Directive({
  selector: 'dialog[appBaseDrawer]',
  exportAs: 'baseDrawer',
  host: {
    class: 'right-drawer',
    '(cancel)': 'onCancel($event)',
    '(click)': 'backdrop($event)',
    '(beforetoggle)': 'prepare($event)',
  },
})
export class BaseDrawer implements AfterViewInit {
  readonly dirty = input<() => boolean>(() => false);
  private readonly element: HTMLDialogElement = inject(ElementRef<HTMLDialogElement>).nativeElement;
  private readonly i18n = inject(I18n);
  private readonly confirms = inject(ConfirmDialogs);

  ngAfterViewInit() {
    installDrawerHandle(this.element, this.i18n);
  }

  prepare(event: ToggleEvent) {
    if (event.newState === 'open') {
      delete this.element.dataset['closeAfterSave'];
    }
  }

  async close() {
    if (!this.element.open) return false;
    if (this.dirty()()) {
      const form = this.element.querySelector<HTMLFormElement>('form[data-drawer-save]');
      const submit = form?.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)');
      const choice = await this.confirms.leave(!!submit);
      if (choice === 'save' && submit && this.element.open && !submit.disabled) {
        this.element.dataset['closeAfterSave'] = 'true';
        submit.click();
      }
      if (choice !== 'discard') return false;
    }
    if (!this.element.isConnected || !this.element.open) return false;
    this.element.close();
    return true;
  }

  onCancel(event: Event) {
    event.preventDefault();
    this.close();
  }

  backdrop(event: MouseEvent) {
    if (event.target !== this.element) return;
    const box = this.element.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right) this.close();
  }
}
