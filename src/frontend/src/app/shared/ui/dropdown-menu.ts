import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { Translate } from '../../core/i18n/i18n';

@Component({
  selector: 'app-dropdown-menu',
  imports: [Translate],
  template: `
    <div class="row-actions" [class.split]="split()" [class.has-menu]="hasMenu() || split()">
      @if (split()) {
        <button
          class="secondary row-action-open"
          type="button"
          (click)="preview.emit()"
          [attr.aria-label]="'row_open_details' | t: { name: rowName() }"
        >
          {{ 'details' | t }}
        </button>
      }
      @if (hasMenu()) {
        <button
          #trigger
          class="secondary row-menu-trigger"
          type="button"
          [attr.popovertarget]="menuId()"
          [attr.aria-label]="'actions_for_row' | t: { name: rowName() }"
          [attr.title]="'actions' | t"
        >
          @if (!split() && !compact()) {
            {{ 'actions' | t }}
          }
          <i
            class="bi"
            [class]="compact() && !split() ? 'bi-three-dots' : 'bi-chevron-down'"
            aria-hidden="true"
          ></i>
        </button>
      } @else if (split()) {
        <button
          class="secondary row-menu-trigger"
          type="button"
          disabled
          [attr.aria-label]="'actions' | t"
        >
          <i class="bi bi-chevron-down" aria-hidden="true"></i>
        </button>
      }
    </div>
    <div
      #panel
      class="row-menu-panel dropdown-menu-surface"
      popover="auto"
      [id]="menuId()"
      role="group"
      [attr.aria-label]="'actions' | t"
      (click)="dismissAfterAction(panel, $event)"
    >
      <ng-content />
    </div>
  `,
})
export class DropdownMenu implements AfterViewInit {
  readonly menuId = input.required<string>();
  readonly compact = input(false);
  readonly split = input(false);
  readonly hasMenu = input(true);
  readonly preview = output<void>();
  readonly rowName = input.required<string>();
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroy = inject(DestroyRef);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  ngAfterViewInit() {
    const host = this.host.nativeElement;
    const row = host.closest('tr, [data-row-actions]');
    if (!row) return;
    const open = (event: MouseEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select'))
        return;
      const trigger = this.trigger()?.nativeElement;
      if (!trigger) return;
      event.preventDefault();
      const panel = this.panel().nativeElement;
      panel.showPopover({ source: trigger });
      panel.querySelector<HTMLElement>('a, button:not(:disabled)')?.focus();
    };
    row.addEventListener('contextmenu', open);
    this.destroy.onDestroy(() => row.removeEventListener('contextmenu', open));
  }

  dismissAfterAction(panel: HTMLElement, event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest('a, button:not(:disabled)')) {
      if (panel.matches(':popover-open')) panel.hidePopover();
    }
  }
}
