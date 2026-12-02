import { PercentPipe } from '@angular/common';
import { Translate, I18n } from '../../core/i18n/i18n';
import { Component, computed, inject, input } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Row, TicketDetails } from '../../shared/data/workspace.types';
import { ticketStatuses } from '../../shared/data/workspace-labels';

const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' });
const dayKey = (date: Date) => dayFormat.format(date);
export const localDay = (value: unknown) =>
  typeof value === 'string' && Number.isFinite(Date.parse(value)) ? dayKey(new Date(value)) : '';
export function daysBack(offset: number) {
  const date = new Date(dayKey(new Date()) + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - offset);
  return dayKey(date);
}

function summarize(tickets: Row[]) {
  return ticketStatuses.map((status) => ({
    ...status,
    count: tickets.filter((ticket) => ticket['status'] === status.value).length,
  }));
}

@Component({
  selector: 'helpdesk-status-chart',
  imports: [Translate, PercentPipe],
  template: `
    <section class="panel" [class.summary-card]="compact()">
      <h2>{{ (compact() ? 'dashboard_status_mix' : 'request_status') | t }}</h2>
      <p class="section-note">{{ period() | t }} {{ 'request_count' | t }}</p>
      @if (tickets().length) {
        <div class="donut-layout">
          <div class="donut" aria-hidden="true" [style.--donut]="gradient()">
            <div class="donut-center">
              <strong>{{ tickets().length }}</strong
              ><span>{{ 'total_requests' | t }}</span>
            </div>
          </div>
          <ul class="chart-legend" [attr.aria-label]="'request_count_by_status' | t">
            @for (entry of entries(); track entry.value) {
              <li>
                <span
                  class="legend-dot"
                  [style.--segment]="'var(--ds-chart-' + entry.color + ')'"
                  aria-hidden="true"
                ></span>
                <span>{{ entry.label | t }}</span
                ><strong
                  >{{ entry.count }}
                  @if (compact()) {
                    <small>({{ entry.count / tickets().length | percent: '1.0-0' }})</small>
                  }
                </strong>
              </li>
            }
          </ul>
        </div>
      } @else {
        <div class="empty-data">
          <i class="bi bi-pie-chart" aria-hidden="true"></i>
          <p>{{ 'no_status_data_yet' | t }}</p>
        </div>
      }
    </section>
  `,
})
export class StatusChart {
  readonly tickets = input.required<Row[]>();
  readonly period = input.required<string>();
  readonly compact = input(false);
  readonly entries = computed(() => summarize(this.tickets()));
  readonly gradient = computed(() => {
    const total = this.tickets().length;
    if (!total) return '';
    let offset = 0;
    const stops = this.entries()
      .filter((entry) => entry.count)
      .map((entry) => {
        const start = offset;
        offset += (entry.count / total) * 100;
        return `var(--ds-chart-${entry.color}) ${start}% ${offset}%`;
      });
    if (stops.length === 1) return stops[0].split(' ')[0];
    return 'conic-gradient(' + stops.join(', ') + ')';
  });
}

@Component({
  selector: 'helpdesk-sla-metrics',
  imports: [Translate],
  template: `
    <section
      class="panel sla-summary"
      [class.summary-card]="compact()"
      [class.dashboard-sla]="compact()"
    >
      <h2>{{ 'sla_metrics' | t }}</h2>
      <dl class="iam-fields iam-metadata">
        @for (metric of metrics(); track metric.label) {
          <div>
            <dt>{{ metric.label | t }}</dt>
            <dd>
              <strong [class.muted]="!metric.value">{{
                metric.value ?? ((compact() ? 'dashboard_no_sla_data' : '—') | t)
              }}</strong>
              @if (compact()) {
                <small class="muted">{{ 'dashboard_target' | t: { target: metric.target } }}</small>
              }
            </dd>
          </div>
        }
      </dl>
    </section>
  `,
})
export class SlaMetrics {
  readonly tickets = input.required<Row[]>();
  readonly compact = input(false);
  private readonly i18n = inject(I18n);
  readonly metrics = computed(() => {
    const tickets = this.tickets() as (Row & TicketDetails)[];
    const response = tickets.flatMap((row) =>
      row['firstResponseAt'] && row.sla?.response ? [row.sla.response.elapsedMs] : [],
    );
    const resolution = tickets.flatMap((row) =>
      row['resolvedAt'] && row.sla?.resolution ? [row.sla.resolution.elapsedMs] : [],
    );
    const eligible = tickets.flatMap((row) => {
      if (!row.sla) return [];
      const states = [row.sla.response?.state, row.sla.resolution?.state];
      if (states.includes('missed') || states.includes('overdue')) return [false];
      if (states.every((state) => state === 'met')) return [true];
      return [];
    });
    const firstContact = tickets.flatMap((row) =>
      typeof row.firstContactResolved === 'boolean' ? [row.firstContactResolved] : [],
    );
    const feedback = tickets.flatMap((row) =>
      typeof row.feedbackHelpful === 'boolean' ? [row.feedbackHelpful] : [],
    );
    const average = (data: number[]) =>
      data.length
        ? this.i18n.text('sla_minutes_value', {
            minutes: Number((data.reduce((sum, x) => sum + x, 0) / data.length / 60000).toFixed(1)),
          })
        : null;
    const percent = (data: boolean[]) =>
      data.length ? Math.round((data.filter(Boolean).length / data.length) * 100) + '%' : null;
    const metrics = [
      {
        label: 'sla_avg_response',
        value: average(response),
        target: this.i18n.text('dashboard_response_target'),
      },
      {
        label: 'sla_avg_resolution',
        value: average(resolution),
        target: this.i18n.text('dashboard_resolution_target'),
      },
      { label: 'sla_compliance', value: percent(eligible), target: '≥ 95%' },
      { label: 'sla_fcr', value: percent(firstContact), target: '≥ 70%' },
    ];
    return this.compact()
      ? metrics
      : [...metrics, { label: 'sla_csat', value: percent(feedback), target: '' }];
  });
}

@Component({
  imports: [Translate, RouterLink],
  template: `
    <div class="page-heading">
      <div>
        <h1>{{ title | t }}</h1>
      </div>
    </div>
    <section class="panel empty-page">
      <i class="bi" [class]="icon" aria-hidden="true"></i>
      <h2>{{ message | t }}</h2>
      <a class="secondary" routerLink="/">{{ 'back_to_overview' | t }}</a>
    </section>
  `,
})
export class BlankPage {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  readonly title = this.data['title'];
  readonly icon = this.data['icon'] ?? 'bi-folder2-open';
  readonly message = this.data['message'] ?? 'feature_pending';
}
