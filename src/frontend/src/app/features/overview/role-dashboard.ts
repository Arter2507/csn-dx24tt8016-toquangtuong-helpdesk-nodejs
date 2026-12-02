import { Session } from '../../core/auth/session';
import { Loading } from '../../shared/ui/loading';
import { Translate, I18n } from '../../core/i18n/i18n';
import { NgTemplateOutlet } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { auditTime, catchError, forkJoin, merge, of, timer } from 'rxjs';
import { QuickTicket } from '../workspace/quick-ticket';
import { Notifications } from '../notifications/notifications';
import {
  ticketPriorities,
  ticketReference,
  ticketStatuses,
} from '../../shared/data/workspace-labels';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row, SlaMetric, TicketDetails } from '../../shared/data/workspace.types';
import { ApiResponse } from '../../core/http/api-response';
import { calendarDay } from '../../shared/date/calendar-date';
import type { Task } from '../tasks/tasks';

const weekdayNames = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const dateKey = (row: Row, field: string) => {
  const date = new Date(String(row[field] ?? ''));
  return Number.isFinite(date.getTime()) ? calendarDay.format(date) : '';
};
const shiftDay = (key: string, offset: number) => {
  const date = new Date(key + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return calendarDay.format(date);
};
const activeTicket = (row: Row) => row['status'] !== 'CLOSED';
const priorityRank = (row: Row) =>
  ticketPriorities.findIndex((item) => item.value === row['priority']);
const newest = (a: Row, b: Row) =>
  String(b['updatedAt'] ?? '').localeCompare(String(a['updatedAt'] ?? '')) || b.id - a.id;

@Component({
  imports: [Translate, Loading, RouterLink, NgTemplateOutlet, QuickTicket],
  styleUrl: './technician-overview.css',
  templateUrl: './role-dashboard.html',
})
export class RoleDashboard implements OnInit {
  private readonly notifications = inject(Notifications);
  readonly ticketReference = ticketReference;
  readonly role = input.required<'technician' | 'user'>();
  readonly i18n = inject(I18n);
  private readonly workspace = inject(WorkspaceService);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);

  // Hai tài khoản cố định đến từ dữ liệu seed của API demo.
  readonly session = inject(Session);
  readonly technicianId = this.session.account()?.id ?? 2;
  readonly requesterId = signal(1);
  readonly today = calendarDay.format(new Date());
  readonly selectedDay = signal(this.today);
  readonly userPeriod = signal<'day' | 'week'>('week');
  readonly data = signal<{ tickets: Row[]; users: Row[] } | null>(null);
  readonly error = signal(false);
  readonly teamTasks = signal<Task[] | null>(null);
  readonly calendarError = signal(false);
  readonly note = signal('');
  readonly noteFeedback = signal('');
  readonly noteChanged = signal(false);

  readonly technician = computed(() => this.role() === 'technician');
  readonly workTabs = [
    { key: 'assigned', label: 'tech_all_assigned' },
    { key: 'working', label: 'tech_working' },
    { key: 'mine', label: 'tech_created' },
  ] as const;
  readonly workFilter = signal<'assigned' | 'working' | 'mine'>('assigned');
  readonly now = signal(Date.now());
  readonly names = computed(
    () => new Map((this.data()?.users ?? []).map((row) => [row.id, String(row['fullName'])])),
  );
  readonly workLists = computed(() => ({
    assigned: this.tickets(),
    working: this.tickets().filter((row) => row['status'] === 'IN_PROGRESS'),
    mine: (this.data()?.tickets ?? []).filter((row) => row['requesterId'] === this.account()),
  }));
  readonly notStarted = computed(
    () =>
      this.tickets().filter((row) => row['status'] === 'NEW' || row['status'] === 'ASSIGNED')
        .length,
  );
  readonly soon = computed(
    () =>
      this.tickets().filter((row) => {
        const cutoff = this.now() + 1800000;
        return this.openClocks(row).some((clock) => {
          const deadline = Date.parse(clock.dueAt);
          return deadline > this.now() && deadline <= cutoff;
        });
      }).length,
  );
  readonly techTiles = computed(() => [
    {
      title: 'tech_sla_soon',
      value: this.soon(),
      hint: 'tech_next_30_minutes',
      icon: 'bi-exclamation-triangle',
      tone: 'warning',
      active: this.soon() > 0,
    },
    {
      title: 'in_progress',
      value: this.processing(),
      hint: 'tech_working',
      icon: 'bi-arrow-repeat',
      tone: 'info',
      active: false,
    },
    {
      title: 'assigned_to_you',
      value: this.tickets().length,
      hint: 'tech_not_started',
      icon: 'bi-person-check',
      tone: 'primary',
      active: false,
    },
    {
      title: 'tech_waiting',
      value: this.tickets().filter((row) =>
        ['PENDING_CUSTOMER', 'RESOLVED'].includes(String(row['status'])),
      ).length,
      hint: 'tech_waiting_hint',
      icon: 'bi-clock-history',
      tone: 'warning',
      active: false,
    },
  ]);
  readonly techPriorityRows = computed(() =>
    [...this.workLists()[this.workFilter()]]
      .filter(
        (row) =>
          this.workFilter() === 'mine' || !['RESOLVED', 'CLOSED'].includes(String(row['status'])),
      )
      .sort(
        (a, b) =>
          priorityRank(b) - priorityRank(a) || this.deadline(a) - this.deadline(b) || newest(a, b),
      )
      .slice(0, 5),
  );
  readonly performance = computed(() => {
    const weekday = new Date(this.today + 'T12:00:00Z').getUTCDay();
    const start = shiftDay(this.today, -((weekday + 6) % 7));
    const completed = (this.tickets() as (Row & TicketDetails)[]).filter((row) => {
      const date = dateKey(row, 'resolvedAt') || dateKey(row, 'closedAt');
      return (
        ['RESOLVED', 'CLOSED'].includes(String(row['status'])) &&
        date >= start &&
        date <= this.today
      );
    });
    const clocks = completed
      .flatMap((row) => [row.sla?.resolution])
      .filter((clock) => clock?.state === 'met' || clock?.state === 'missed');
    const ratings = completed
      .map((row) => row.feedbackHelpful)
      .filter((rating) => typeof rating === 'boolean');
    const rate = (count: number, total: number) =>
      total ? Math.round((count * 100) / total) + '%' : '—';
    return {
      completed: completed.length,
      sla: rate(clocks.filter((clock) => clock?.state === 'met').length, clocks.length),
      csat: rate(ratings.filter(Boolean).length, ratings.length),
    };
  });

  private openClocks(row: Row & TicketDetails) {
    if (['RESOLVED', 'CLOSED'].includes(String(row['status']))) return [];
    return [row.sla?.response, row.sla?.resolution].filter(
      (clock): clock is SlaMetric => !!clock && ['open', 'near', 'overdue'].includes(clock.state),
    );
  }
  nextSla(row: Row) {
    return this.openClocks(row).sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))[0];
  }
  private deadline(row: Row) {
    const clock = this.nextSla(row);
    return clock ? Date.parse(clock.dueAt) : Infinity;
  }
  techDate(value: string) {
    const time = Date.parse(value);
    return Number.isFinite(time)
      ? new Intl.DateTimeFormat(this.i18n.language(), {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Asia/Ho_Chi_Minh',
        }).format(time)
      : '—';
  }
  workQuery(filter: 'assigned' | 'working' | 'mine') {
    if (filter === 'mine') return { requesterId: this.account() };
    return {
      assigneeId: this.account(),
      ...(filter === 'working' ? { status: 'IN_PROGRESS' } : {}),
    };
  }
  readonly account = computed(
    () =>
      this.session.account()?.id ?? (this.technician() ? this.technicianId : this.requesterId()),
  );
  readonly profile = computed(() => this.data()?.users.find((row) => row.id === this.account()));
  readonly displayName = computed(
    () => this.session.account()?.fullName || String(this.profile()?.['fullName'] ?? ''),
  );
  readonly scope = computed(() =>
    this.technician() ? { assigneeId: this.account() } : { requesterId: this.account() },
  );
  readonly tickets = computed(() => {
    const field = this.technician() ? 'assigneeId' : 'requesterId';
    return (this.data()?.tickets ?? [])
      .filter((ticket) => ticket[field] === this.account())
      .sort(newest);
  });
  readonly open = computed(() => this.tickets().filter(activeTicket));
  readonly createdByMe = computed(() =>
    (this.data()?.tickets ?? [])
      .filter((ticket) => ticket['requesterId'] === this.account())
      .sort(newest)
      .slice(0, 6),
  );
  readonly dueSoon = computed(
    () =>
      this.open().filter((row: Row & TicketDetails) =>
        [row.sla?.response, row.sla?.resolution].some((metric) => metric?.state === 'near'),
      ).length,
  );
  readonly handled = computed(
    () =>
      this.tickets().filter((row) => ['RESOLVED', 'CLOSED'].includes(String(row['status']))).length,
  );
  readonly waiting = computed(
    () => this.tickets().filter((row) => row['status'] === 'RESOLVED').length,
  );
  readonly processing = computed(
    () => this.tickets().filter((row) => row['status'] === 'IN_PROGRESS').length,
  );
  readonly techDay = computed(() =>
    this.tickets().filter((row) => dateKey(row, 'updatedAt') === this.selectedDay()),
  );
  readonly scheduledTasks = computed(() =>
    (this.teamTasks() ?? []).filter((task) => task.assigneeId === this.account()),
  );
  readonly selectedTasks = computed(() =>
    this.scheduledTasks().filter((task) => task.dueDate === this.selectedDay()),
  );
  readonly weekStart = computed(() => {
    const key = this.selectedDay();
    const weekday = new Date(key + 'T12:00:00Z').getUTCDay();
    return shiftDay(key, -((weekday + 6) % 7));
  });
  readonly week = computed(() =>
    weekdayNames.map((label, index) => {
      const date = shiftDay(this.weekStart(), index);
      const tasks = this.scheduledTasks().filter((task) => task.dueDate === date);
      return {
        label,
        date,
        count: this.tickets().filter((row) => dateKey(row, 'updatedAt') === date).length,
        statuses: [...new Set(tasks.map((task) => task.status))],
        taskCount: tasks.length,
      };
    }),
  );
  readonly userStart = computed(() => {
    if (this.userPeriod() === 'day') return this.today;
    const weekday = new Date(this.today + 'T12:00:00Z').getUTCDay();
    return shiftDay(this.today, -((weekday + 6) % 7));
  });
  readonly userRows = computed(() =>
    this.tickets()
      .filter((row) => {
        const date = dateKey(row, 'createdAt');
        return date >= this.userStart() && date <= this.today;
      })
      .sort((a, b) => b.id - a.id)
      .slice(0, 8),
  );
  readonly priorityRows = computed(() =>
    [...this.open()].sort((a, b) => priorityRank(b) - priorityRank(a) || newest(a, b)).slice(0, 5),
  );

  constructor() {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroy)).subscribe((params) => {
      this.requesterId.set(
        params.get('account') === String(this.technicianId) ? this.technicianId : 1,
      );
    });
    try {
      this.note.set(localStorage.getItem('tram-meo:notes:' + this.technicianId) ?? '');
    } catch {
      this.noteFeedback.set('your_browser_is_blocking_note_storage');
    }
  }

  ngOnInit() {
    this.load();
    if (this.technician()) this.loadWeekTasks();
    merge(this.notifications.ticketChanges, timer(30000, 30000))
      .pipe(auditTime(200), takeUntilDestroyed(this.destroy))
      .subscribe(() => this.load());
  }

  refresh() {
    this.load();
    if (this.technician()) this.loadWeekTasks();
  }

  loadWeekTasks() {
    this.calendarError.set(false);
    this.http
      .get<ApiResponse<{ tasks: Task[] }>>('/api/v1/tasks')
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ data }) => this.teamTasks.set(data.tasks),
        error: () => this.calendarError.set(true),
      });
  }

  load() {
    this.now.set(Date.now());
    this.error.set(false);
    forkJoin({
      tickets: this.workspace.listAll('tickets'),
      users: this.workspace.listAll('users').pipe(catchError(() => of([]))),
    })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (data) => this.data.set(data),
        error: () => this.error.set(true),
      });
  }

  shortDate(date: string) {
    return date.slice(8) + '/' + date.slice(5, 7);
  }
  moveWeek(offset: number) {
    this.selectedDay.update((date) => shiftDay(date, offset * 7));
  }
  status(value: unknown) {
    return ticketStatuses.find((item) => item.value === value);
  }
  priority(value: unknown) {
    return ticketPriorities.find((item) => item.value === value);
  }

  setNote(value: string) {
    this.note.set(value);
    this.noteChanged.set(true);
    this.noteFeedback.set('');
  }

  saveNote() {
    try {
      localStorage.setItem('tram-meo:notes:' + this.technicianId, this.note());
      this.noteChanged.set(false);
      this.noteFeedback.set('saved_in_this_browser');
    } catch {
      this.noteFeedback.set('we_couldnt_save_your_note_in_this_browser');
    }
  }
}
