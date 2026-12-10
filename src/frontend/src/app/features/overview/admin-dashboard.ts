import { TableToolbar } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { auditTime, catchError, forkJoin, map, merge, of, Subject, switchMap, timer } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { Session } from '../../core/auth/session';
import { Translate } from '../../core/i18n/i18n';
import {
  ticketPriorities,
  ticketReference,
  ticketStatuses,
} from '../../shared/data/workspace-labels';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row, TicketDetails } from '../../shared/data/workspace.types';
import { DataTable } from '../../shared/ui/data-table';
import { EntityMark } from '../../shared/ui/entity-mark';
import { Loading } from '../../shared/ui/loading';
import { CategoryService } from '../categories/services/category.service';
import { Notifications } from '../notifications/notifications';
import { QuickTicket } from '../workspace/quick-ticket';
import { TicketQuickActions } from '../workspace/ticket-quick-actions';
import { daysBack, localDay, SlaMetrics, StatusChart } from './pages';

interface Load {
  id: number;
  name: string;
  count: number;
}
const critical = (row: Row & TicketDetails) =>
  !['RESOLVED', 'CLOSED'].includes(String(row['status'])) &&
  (row['priority'] === 'URGENT' ||
    [row.sla?.response?.state, row.sla?.resolution?.state].some(
      (state) => state === 'near' || state === 'overdue',
    ));
const unassigned = (row: Row) => row['status'] === 'NEW' && row['assigneeId'] == null;

@Component({
  imports: [
    TableToolbar,
    CustomSelect,
    FormsModule,
    RouterLink,
    Translate,
    DataTable,
    EntityMark,
    Loading,
    SlaMetrics,
    StatusChart,
    QuickTicket,
    TicketQuickActions,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
})
export class AdminDashboard {
  private readonly service = inject(WorkspaceService);
  private readonly categoryService = inject(CategoryService);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  readonly session = inject(Session);
  readonly days = signal(7);
  readonly dataDays = signal(7);
  readonly periods = [
    { days: 1, label: 'today' },
    { days: 7, label: 'last_7_days' },
    { days: 30, label: 'last_30_days' },
  ];
  readonly periodLabel = computed(
    () => this.periods.find(({ days }) => days === this.dataDays())!.label,
  );
  readonly filter = signal<'all' | 'unassigned' | 'critical'>('all');
  readonly refresh = new Subject<void>();
  readonly tickets = signal<(Row & TicketDetails)[] | null>(null);
  readonly categories = signal(new Map<number, string>());
  readonly workload = signal<Load[]>([]);
  readonly names = new Map<number, string>();
  readonly pending = signal(true);
  readonly error = signal(false);
  readonly ticketReference = ticketReference;
  readonly workloadMax = computed(() => Math.max(1, ...this.workload().map(({ count }) => count)));
  readonly since = computed(() => daysBack(this.dataDays() - 1));
  readonly trend = computed(() => {
    const days = this.dataDays();
    const points = new Map<string, number>();
    const scale = days === 30 ? 5 : 1;
    for (const row of this.tickets() ?? []) {
      const day = localDay(row['createdAt']);
      points.set(day, (points.get(day) ?? 0) + 1);
    }
    return Array.from({ length: Math.ceil(days / scale) }, (_, index) => {
      const offset = days - 1 - index * scale;
      const start = daysBack(offset);
      const end = daysBack(offset - scale + 1);
      let count = 0;
      for (let n = 0; n < scale; n++) count += points.get(daysBack(offset - n)) ?? 0;
      const label = (date: string) => date.slice(8) + '/' + date.slice(5, 7);
      return {
        start,
        label: label(start),
        range: scale === 1 ? label(start) : label(start) + ' – ' + label(end),
        count,
      };
    });
  });
  readonly trendMax = computed(() => Math.max(1, ...this.trend().map(({ count }) => count)));
  readonly queues = computed(() => {
    const all = this.tickets() ?? [];
    return { all, unassigned: all.filter(unassigned), critical: all.filter(critical) };
  });
  readonly queueTabs = [
    { value: 'all', label: 'all' },
    { value: 'unassigned', label: 'unassigned' },
    { value: 'critical', label: 'dashboard_critical' },
  ] as const;
  readonly queue = computed(() =>
    [...this.queues()[this.filter()]]
      .sort(
        (a, b) =>
          Number(unassigned(b)) - Number(unassigned(a)) ||
          Number(critical(b)) - Number(critical(a)) ||
          String(b['updatedAt']).localeCompare(String(a['updatedAt'])) ||
          b.id - a.id,
      )
      .slice(0, 8),
  );
  readonly categoryBreakdown = computed(() => {
    const counts = new Map<number, number>();
    for (const row of this.tickets() ?? []) {
      const id = Number(row['categoryId']);
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const labels = this.categories();
    return [...counts.entries()]
      .map(([id, count]) => ({ id, count, name: labels.get(id) }))
      .sort((a, b) => b.count - a.count || (a.name ?? '').localeCompare(b.name ?? ''))
      .slice(0, 6);
  });

  readonly metrics = computed(() => {
    const rows = this.tickets() ?? [];
    const processing = rows.filter((row) => row['status'] === 'IN_PROGRESS');
    const tracked = processing.filter((row) => row.sla?.resolution);
    const waiting = rows.filter((row) => row['status'] === 'PENDING_CUSTOMER');
    const old = waiting.filter((row) => {
      const entered = row['pendingCustomerSince'] ??
        row.history?.filter(event => event.status === 'PENDING_CUSTOMER').at(-1)?.at;
      return typeof entered === 'string' && Date.now() - Date.parse(entered) >= 86_400_000;
    }).length;
    const today = daysBack(0);
    const newToday = rows.filter((row) => localDay(row['createdAt']) === today).length;
    return [
      {
        label: 'unassigned',
        count: this.queues().unassigned.length,
        icon: 'bi-exclamation-triangle',
        tone: 'orange',
        note: 'dashboard_dispatch_now',
        value: 0,
      },
      {
        label: 'dashboard_new',
        count: rows.filter((row) => row['status'] === 'NEW').length,
        icon: 'bi-inbox',
        tone: 'blue',
        note: 'dashboard_new_today',
        value: newToday,
      },
      {
        label: 'in_progress',
        count: processing.length,
        icon: 'bi-gear',
        tone: 'indigo',
        note: tracked.length ? 'dashboard_on_time' : 'dashboard_no_sla_data',
        value: tracked.length
          ? Math.round(
              (100 *
                tracked.filter((row) => !['overdue', 'missed'].includes(row.sla!.resolution!.state))
                  .length) /
                tracked.length,
            )
          : 0,
      },
      {
        label: 'waiting_for_customer',
        count: waiting.length,
        icon: 'bi-hourglass-split',
        tone: 'amber',
        note: 'dashboard_wait_old',
        value: old,
      },
    ];
  });

  constructor() {
    merge(
      of(null),
      this.refresh,
      merge(inject(Notifications).ticketChanges, timer(30000, 30000)).pipe(auditTime(200)),
    )
      .pipe(
        switchMap(() => {
          this.pending.set(true);
          this.error.set(false);
          const days = this.days();
          return forkJoin({
            period: of(days),
            tickets: this.service.listAll('tickets', { createdSince: daysBack(days - 1), view: 'summary' }),
            categories: this.categoryService.listAll(),
            workload:
              this.session.mode() === 'mysql'
                ? this.http
                    .get<ApiResponse<Load[]>>('/api/v1/tickets/overview-workload')
                    .pipe(map(({ data }) => data))
                : of([] as Load[]),
          }).pipe(catchError(() => of(null)));
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((data) => {
        this.pending.set(false);
        if (!data) {
          this.error.set(true);
          return;
        }
        this.dataDays.set(data.period);
        this.tickets.set(data.tickets);
        this.categories.set(
          new Map(data.categories.map((category) => [category.id, category.name])),
        );
        this.workload.set(data.workload);
      });
  }

  selectPeriod(days: number) {
    if (this.days() === days) return;
    this.days.set(days);
    this.refresh.next();
  }

  priority(value: unknown) {
    return ticketPriorities.find((entry) => entry.value === value);
  }
  status(value: unknown) {
    return ticketStatuses.find((entry) => entry.value === value);
  }
}
