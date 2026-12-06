import { Component, computed, input, output } from '@angular/core';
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
  styles: [
    '.page-stepper { flex-wrap: wrap; }',
    '.numbered-page { min-inline-size: 2.25rem; padding-inline: 0.35rem; }',
    '.numbered-page[aria-current="page"] { background: #1e3a8a; border-color: #1e3a8a; color: white; }',
  ],
  template: `
    @if (pages() > 1 || extended()) {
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
        @if (extended()) {
          @for (item of visiblePages(); track $index) {
            @if (item === null) {
              <span aria-hidden="true">…</span>
            } @else {
              <button type="button" class="secondary numbered-page"
                [attr.aria-current]="page() === item ? 'page' : null"
                (click)="moved.emit(item)">{{ item }}</button>
            }
          }
        } @else {
          <span aria-live="polite">{{ page() }} / {{ pages() }}</span>
        }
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
  readonly extended = input(false);
  readonly moved = output<number>();
  readonly visiblePages = computed<(number | null)[]>(() => {
    const last = this.pages();
    if (last <= 5) return Array.from({ length: last }, (_, i) => i + 1);
    const start = Math.max(2, Math.min(this.page(), last - 3));
    const end = Math.min(last - 1, start + (start === 2 ? 1 : 2));
    return [
      1,
      ...(start > 2 ? [null] : []),
      ...Array.from({ length: end - start + 1 }, (_, i) => start + i),
      ...(end < last - 1 ? [null] : []),
      last,
    ];
  });
}
