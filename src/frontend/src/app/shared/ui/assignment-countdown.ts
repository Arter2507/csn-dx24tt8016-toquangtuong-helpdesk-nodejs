import { Component, computed, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timer } from 'rxjs';
import { Translate } from '../../core/i18n/i18n';

@Component({
  selector: 'app-assignment-countdown',
  imports: [Translate],
  template: `
    @if (at(); as date) {
      <span
        class="assignment-countdown badge"
        [class.due-soon]="seconds() < 120"
        [class.due-now]="seconds() < 30"
      >
        {{
          (seconds() > 0 ? 'auto_assign_countdown' : 'auto_assign_waiting') | t: { time: display() }
        }}
        <time [attr.datetime]="date" hidden></time>
      </span>
    }
  `,
})
export class AssignmentCountdown {
  readonly at = input<string | null>(null);
  private readonly now = signal(Date.now());
  readonly seconds = computed(() =>
    Math.max(0, Math.ceil((Date.parse(this.at() ?? '') - this.now()) / 1000) || 0),
  );
  readonly display = computed(
    () =>
      String(Math.floor(this.seconds() / 60)).padStart(2, '0') +
      ':' +
      String(this.seconds() % 60).padStart(2, '0'),
  );

  constructor() {
    timer(1000, 1000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.now.set(Date.now()));
  }
}
