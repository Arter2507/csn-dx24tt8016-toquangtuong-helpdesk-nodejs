import { Component, inject, input, output, signal } from '@angular/core';
import { I18n, Translate } from '../../core/i18n/i18n';
import { ConfirmDialogs } from './confirm-modal';

export class RowSelection {
  readonly ids = signal(new Set<number>());

  set(ids: number[], checked: boolean) {
    this.ids.update((selected) => {
      const updated = new Set(selected);
      for (const id of ids) {
        if (checked) updated.add(id);
        else updated.delete(id);
      }
      return updated;
    });
  }

  clear() {
    this.ids.set(new Set());
  }
}

@Component({
  selector: 'app-selection-summary',
  imports: [Translate],
  template: `
    <strong role="status">{{ 'selected_count' | t: { count: count() } }}</strong>
    <button type="button" class="text-button" [disabled]="busy()" (click)="clear.emit()">
      {{ 'clear_selection' | t }}
    </button>
  `,
})
export class SelectionSummary {
  readonly count = input.required<number>();
  readonly busy = input(false);
  readonly clear = output<void>();
}

@Component({
  selector: 'app-batch-state',
  imports: [Translate, SelectionSummary],
  template: `
    <div class="bulk-toolbar">
      <app-selection-summary [count]="count()" [busy]="busy()" (clear)="clear.emit()" />
      <button type="button" class="secondary" [disabled]="blocked() || busy()" (click)="ask(true)">
        <i class="bi bi-check-circle" aria-hidden="true"></i>{{ enableLabel() | t }}
      </button>
      <button type="button" class="secondary" [disabled]="blocked() || busy()" (click)="ask(false)">
        <i class="bi bi-pause-circle" aria-hidden="true"></i>{{ disableLabel() | t }}
      </button>
    </div>
    @if (blocked()) {
      <p class="muted batch-hint" role="status">{{ 'batch_members_outside_scope' | t }}</p>
    }
  `,
})
export class BatchStateActions {
  readonly count = input.required<number>();
  readonly enableLabel = input.required<string>();
  readonly disableLabel = input.required<string>();
  readonly blocked = input(false);
  readonly busy = input(false);
  readonly clear = output<void>();
  readonly apply = output<boolean>();
  private readonly confirms = inject(ConfirmDialogs);
  private readonly i18n = inject(I18n);

  async ask(enabled: boolean) {
    const count = this.count();
    if (!count || this.blocked() || this.busy()) return;
    const accepted = await this.confirms.ask({
      title: 'confirm_state_title',
      message: 'confirm_state_body',
      params: { count, action: this.i18n.text(enabled ? this.enableLabel() : this.disableLabel()) },
      accept: 'confirm_state_apply',
      danger: !enabled,
    });
    if (accepted && this.count() === count && !this.blocked() && !this.busy())
      this.apply.emit(enabled);
  }
}
