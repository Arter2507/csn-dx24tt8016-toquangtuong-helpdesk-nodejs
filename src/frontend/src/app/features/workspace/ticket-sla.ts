import { CustomSelect } from '../../shared/ui/custom-select';
import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { finalize, timer } from 'rxjs';
import { Session } from '../../core/auth/session';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row, SlaMetric, TicketDetails } from '../../shared/data/workspace.types';

@Component({
  selector: 'app-ticket-sla',
  imports: [CustomSelect, DatePipe, FormsModule, Translate],
  template: `
    @if (ticket().sla; as sla) {
      <section class="iam-fieldset sla-card">
        <h3>{{ 'sla_ticket' | t }}</h3>
        <dl class="iam-fields iam-metadata">
          @for (entry of metrics(); track entry.label) {
            <div>
              <dt>{{ entry.label | t }}</dt>
              @if (status(entry.metric) !== 'paused') {
                <dd>{{ entry.metric.dueAt | date: 'dd/MM/yyyy HH:mm' : '+0700' }}</dd>
              }
              <dd>
                <span class="badge" [attr.data-tone]="tone(status(entry.metric))">
                  {{ 'sla_' + status(entry.metric) | t }}
                </span>
                @if (active(entry.metric) || status(entry.metric) === 'paused') {
                  <strong class="sla-countdown">{{
                    remaining(entry.metric, sla.sampledAt)
                  }}</strong>
                }
              </dd>
            </div>
          }
        </dl>
        @if (sla.holdReason) {
          <p class="muted">{{ 'sla_hold_' + sla.holdReason | t }}</p>
        }
        @if (canManage()) {
          @if (editing()) {
            <div class="field sla-hold-form">
              @if (!sla.holdReason) {
                <label class="field"
                  >{{ 'sla_hold_reason' | t }}
                  <select appCustomSelect name="slaHoldReason" [(ngModel)]="reason">
                    <option value="MAINTENANCE">{{ 'sla_hold_MAINTENANCE' | t }}</option>
                    <option value="THIRD_PARTY">{{ 'sla_hold_THIRD_PARTY' | t }}</option>
                  </select>
                </label>
              }
              <label class="field"
                >{{ 'sla_hold_note' | t }}
                <textarea
                  name="slaHoldNote"
                  maxlength="2000"
                  rows="2"
                  [(ngModel)]="note"
                ></textarea>
              </label>
              <div class="iam-actions">
                <button
                  type="button"
                  class="primary"
                  (click)="save()"
                  [disabled]="busy() || !note.trim()"
                >
                  {{ (sla.holdReason ? 'sla_resume' : 'sla_pause') | t }}
                </button>
                <button
                  type="button"
                  class="secondary"
                  (click)="editing.set(false)"
                  [disabled]="busy()"
                >
                  {{ 'cancel' | t }}
                </button>
              </div>
            </div>
          } @else {
            <button type="button" class="secondary" (click)="begin()">
              {{ (sla.holdReason ? 'sla_resume' : 'sla_pause') | t }}
            </button>
          }
        }
        @if (error()) {
          <p class="notice error" role="alert">{{ error() | t }}</p>
        }
      </section>
    }
  `,
})
export class TicketSla {
  readonly ticket = input.required<Row & TicketDetails>();
  readonly personal = input(false);
  readonly changed = output<Row & TicketDetails>();
  private readonly session = inject(Session);
  private readonly service = inject(WorkspaceService);
  readonly now = signal(Date.now());
  readonly busy = signal(false);
  readonly editing = signal(false);
  readonly error = signal('');
  note = '';
  reason = 'MAINTENANCE';
  private version = 0;

  readonly metrics = computed(() => {
    const sla = this.ticket().sla;
    const entries = [
      { label: 'sla_response_due', metric: sla?.response },
      { label: 'sla_resolution_due', metric: sla?.resolution },
    ];
    return entries.filter((entry): entry is { label: string; metric: SlaMetric } => !!entry.metric);
  });

  readonly canManage = computed(() => {
    const ticket = this.ticket();
    return (
      !this.personal() &&
      !ticket.mergedInto &&
      ticket['status'] === 'IN_PROGRESS' &&
      !!ticket.sla?.resolution &&
      (this.session.hasRole('ADMIN') || ticket.canProcess === true)
    );
  });

  constructor() {
    timer(1000, 1000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.now.set(Date.now()));
  }

  begin() {
    this.error.set('');
    this.note = '';
    this.version = Number(this.ticket()['version']);
    this.editing.set(true);
  }

  dirty() {
    return this.editing() && (this.busy() || !!this.note.trim());
  }

  save() {
    if (this.busy() || !this.note.trim()) return;
    this.error.set('');
    this.busy.set(true);
    this.service
      .ticketAction(this.ticket().id, this.version, 'sla-hold', {
        reason: this.ticket().sla?.holdReason ? null : this.reason,
        note: this.note.trim(),
      })
      .pipe(finalize(() => this.busy.set(false)))
      .subscribe({
        next: ({ data }) => {
          this.editing.set(false);
          this.changed.emit(data);
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  active(metric: SlaMetric) {
    return metric.state === 'open' || metric.state === 'near';
  }

  status(metric: SlaMetric) {
    if (!this.active(metric)) return metric.state;
    if (Date.parse(metric.dueAt) < this.now()) return 'overdue';
    if (Date.parse(metric.riskAt) <= this.now()) return 'near';
    return 'open';
  }

  tone(status: string) {
    if (status === 'overdue' || status === 'missed') return 'danger';
    if (status === 'near') return 'warning';
    if (status === 'open' || status === 'met') return 'success';
    return 'info';
  }

  remaining(metric: SlaMetric, sampledAt: number) {
    const window = metric.window;
    const spent = !this.active(metric)
      ? 0
      : window
        ? Math.max(0, Math.min(this.now(), window.end) - Math.max(sampledAt, window.start))
        : Math.max(0, this.now() - sampledAt);
    const seconds = Math.max(0, Math.ceil((metric.remainingMs - spent) / 1000));
    return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
      .map((unit) => String(unit).padStart(2, '0'))
      .join(':');
  }
}
