import { AfterViewInit, Directive, ElementRef, inject, input } from '@angular/core';
import { ConfirmDialogs } from './confirm-modal';
import { I18n } from '../../core/i18n/i18n';

const minWidth = 420;
const maxWidth = 900;
const key = 'support-drawer-width';

export function installDrawerHandle(dialog: HTMLDialogElement, label: string) {
  const handle = document.createElement('button');
  handle.type = 'button';
  handle.className = 'drawer-resize';
  handle.setAttribute('aria-label', label);
  function resize(width: number, persist = false) {
    const next = Math.round(Math.max(minWidth, Math.min(maxWidth, width)));
    dialog.style.setProperty('--drawer-width', next + 'px');
    if (persist) {
      try {
        localStorage.setItem(key, String(next));
      } catch {
        // Width remains available for this drawer.
      }
    }
  }
  restoreDrawerWidth(dialog);
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || innerWidth <= minWidth) return;
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    const origin = event.clientX;
    const width = dialog.getBoundingClientRect().width;
    const move = (next: PointerEvent) => resize(width + origin - next.clientX);
    handle.addEventListener('pointermove', move);
    handle.addEventListener(
      'lostpointercapture',
      () => {
        handle.removeEventListener('pointermove', move);
        resize(dialog.getBoundingClientRect().width, true);
      },
      { once: true },
    );
  });
  handle.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const width = dialog.getBoundingClientRect().width;
    resize(
      event.key === 'Home'
        ? minWidth
        : event.key === 'End'
          ? maxWidth
          : width + (event.key === 'ArrowLeft' ? 24 : -24),
      true,
    );
  });
  dialog.append(handle);
}

function restoreDrawerWidth(dialog: HTMLDialogElement) {
  try {
    const stored = Number(localStorage.getItem(key));
    if (stored >= minWidth && stored <= maxWidth)
      dialog.style.setProperty('--drawer-width', stored + 'px');
  } catch {
    // Storage can be unavailable in private contexts.
  }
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
  readonly resizable = input(true);
  private readonly element: HTMLDialogElement = inject(ElementRef<HTMLDialogElement>).nativeElement;
  private readonly i18n = inject(I18n);
  private readonly confirms = inject(ConfirmDialogs);

  ngAfterViewInit() {
    if (this.resizable()) installDrawerHandle(this.element, this.i18n.text('drawer_resize'));
  }

  prepare(event: ToggleEvent) {
    if (event.newState === 'open') {
      delete this.element.dataset['closeAfterSave'];
      if (this.resizable()) restoreDrawerWidth(this.element);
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
