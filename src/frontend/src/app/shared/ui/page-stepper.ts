import { Component, input, output } from '@angular/core';
import { Translate } from '../../core/i18n/i18n';

export function pageOf<T>(rows: T[], requested: number, size: number) {
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(Math.max(1, requested), pages);
  const start = (page - 1) * size;
  return { page, pages, total: rows.length, rows: rows.slice(start, start + size) };
}

@Component({
  selector: 'app-page-stepper',
  imports: [Translate],
  template: `
    @if (pages() > 1) {
      <nav class="page-stepper" [attr.aria-label]="'pagination' | t">
        <button
          type="button"
          class="secondary"
          [disabled]="page() <= 1"
          (click)="moved.emit(page() - 1)"
          [attr.aria-label]="'previous' | t"
        >
          <i class="bi bi-chevron-left" aria-hidden="true"></i>
        </button>
        <span aria-live="polite">{{ page() }} / {{ pages() }}</span>
        <button
          type="button"
          class="secondary"
          [disabled]="page() >= pages()"
          (click)="moved.emit(page() + 1)"
          [attr.aria-label]="'next' | t"
        >
          <i class="bi bi-chevron-right" aria-hidden="true"></i>
        </button>
      </nav>
    }
  `,
})
export class PageStepper {
  readonly page = input.required<number>();
  readonly pages = input.required<number>();
  readonly moved = output<number>();
}
