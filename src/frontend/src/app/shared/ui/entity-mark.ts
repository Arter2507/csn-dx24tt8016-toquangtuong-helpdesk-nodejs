import { Component, computed, input, signal } from '@angular/core';

@Component({
  selector: 'app-entity-mark',
  host: { class: 'entity-mark', '[class.entity-avatar]': '!icon()', 'aria-hidden': 'true' },
  template: `
    @if (src() && failed() !== src()) {
      <img [src]="src()" alt="" (error)="failed.set(src())" />
    } @else if (icon()) {
      <i class="bi" [class]="icon()"></i>
    } @else {
      {{ initials() }}
    }
  `,
})
export class EntityMark {
  readonly name = input('');
  readonly icon = input('');
  readonly src = input('');
  readonly failed = signal('');
  readonly initials = computed(() => {
    const words = this.name().trim().split(/\s+/).filter(Boolean);
    return (
      words
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
        .toLocaleUpperCase() || '—'
    );
  });
}
