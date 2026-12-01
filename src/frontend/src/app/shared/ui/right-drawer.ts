import { Directive, ElementRef, inject, input } from '@angular/core';
import { I18n } from '../../core/i18n/i18n';

const min = 360;
const max = 960;
export function resizeFromLeft(dialog: HTMLElement, event: PointerEvent) {
  if (event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return;
  const handle = event.currentTarget;
  const origin = event.clientX;
  const width = dialog.getBoundingClientRect().width;
  event.preventDefault();
  handle.setPointerCapture(event.pointerId);
  const move = (next: PointerEvent) => {
    const size = Math.max(
      Math.min(min, innerWidth),
      Math.min(max, innerWidth, width + origin - next.clientX),
    );
    dialog.style.setProperty('--drawer-width', size + 'px');
  };
  handle.addEventListener('pointermove', move);
  handle.addEventListener(
    'lostpointercapture',
    () => handle.removeEventListener('pointermove', move),
    { once: true },
  );
}

@Directive({
  selector: 'dialog[appRightDrawer]',
  exportAs: 'rightDrawer',
  host: {
    class: 'right-drawer',
    '(cancel)': 'onCancel($event)',
    '(click)': 'backdrop($event)',
  },
})
export class RightDrawer {
  readonly dirty = input<() => boolean>(() => false);
  private readonly element = inject(ElementRef<HTMLDialogElement>).nativeElement;
  private readonly i18n = inject(I18n);

  close() {
    if (this.dirty()() && !window.confirm(this.i18n.text('unsaved_drawer_changes'))) return false;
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

  resize(event: PointerEvent) {
    resizeFromLeft(this.element, event);
  }
}
