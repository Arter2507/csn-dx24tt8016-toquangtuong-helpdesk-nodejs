import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { Translate } from '../../core/i18n/i18n';

@Component({
  selector: 'app-row-menu',
  imports: [Translate],
  template: `
    <button
      #trigger
      class="secondary row-menu-trigger"
      type="button"
      [attr.popovertarget]="menuId()"
      [attr.aria-label]="'actions_for_row' | t: { name: rowName() }"
      [attr.title]="compact() ? ('actions' | t) : null"
    >
      @if (!compact()) {
        {{ 'actions' | t }}
      }
      <i
        class="bi"
        [class]="compact() ? 'bi-three-dots' : 'bi-chevron-down'"
        aria-hidden="true"
      ></i>
    </button>
    <div
      #panel
      class="row-menu-panel"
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
export class RowMenu implements AfterViewInit {
  readonly menuId = input.required<string>();
  readonly compact = input(false);
  readonly rowName = input.required<string>();
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly destroy = inject(DestroyRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  ngAfterViewInit() {
    const host = this.host.nativeElement;
    const row = host.closest('tr, [data-row-actions]');
    if (!row) return;
    const open = (event: MouseEvent) => {
      if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select'))
        return;
      event.preventDefault();
      const panel = this.panel().nativeElement;
      panel.showPopover({ source: this.trigger().nativeElement });
      panel.querySelector<HTMLElement>('a, button:not(:disabled)')?.focus();
    };
    row.addEventListener('contextmenu', open);
    this.destroy.onDestroy(() => row.removeEventListener('contextmenu', open));
  }

  dismissAfterAction(panel: HTMLElement, event: MouseEvent) {
    if (event.target instanceof Element && event.target.closest('a, button:not(:disabled)')) {
      panel.hidePopover();
    }
  }
}
