import { HttpClient } from '@angular/common/http';
import { FilterToolbar } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { DateMode, UnifiedDatePicker } from '../../shared/date/unified-date-picker';
import { of } from 'rxjs';
import { I18n, Translate } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { DataTable } from '../../shared/ui/data-table';
import { Loading } from '../../shared/ui/loading';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { downloadFile, printDocument } from '../../shared/ui/file-export';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { ticketReference, ticketStatus } from '../../shared/data/workspace-labels';
import { Row, TicketDetails } from '../../shared/data/workspace.types';
import { CategoryService } from '../categories/services/category.service';
import { Category } from '../categories/interfaces/category';
import { daysBack, localDay } from './pages';
import { csv, ExportRows, spreadsheet } from './report-spreadsheet';

type Ticket = Row & TicketDetails;
type Topic = 'category' | 'technician' | 'sla' | 'department';
type Option = { id: string | number; label: string };
interface Summary {
  rows: Ticket[];
  total: ReturnType<typeof statistics>;
  previous: ReturnType<typeof statistics> | null;
  groups: Record<Topic, Record<string, ReturnType<typeof statistics>>>;
}
type Measure = 'received' | 'closed' | 'working' | 'overdue' | 'completion' | 'duration' | 'sla';
type Filters = ReturnType<typeof defaultFilters>;
const dayMs = 86400000;
const tabs: Topic[] = ['category', 'technician', 'sla', 'department'];
const columns: Measure[] = [
  'received',
  'closed',
  'working',
  'overdue',
  'completion',
  'duration',
  'sla',
];
const time = (day: string) => Date.parse(day + 'T00:00:00+07:00');
const closedTime = (row: Ticket) =>
  Date.parse(
    String(
      row['closedAt'] ||
        row.history?.filter((event) => event.status === 'CLOSED').at(-1)?.at ||
        (row['status'] === 'CLOSED' ? row['updatedAt'] : ''),
    ),
  );
const completionTime = (row: Ticket) =>
  ['RESOLVED', 'CLOSED'].includes(String(row['status']))
    ? Date.parse(
        String(
          row['resolvedAt'] ||
            row.history?.filter((event) => event.status === 'RESOLVED').at(-1)?.at ||
            row['closedAt'] ||
            row['updatedAt'],
        ),
      )
    : NaN;
const createdTime = (row: Ticket) => Date.parse(String(row['createdAt']));
const checks = (row: Ticket) => [row.sla?.response, row.sla?.resolution].filter((clock) => !!clock);
const overdue = (row: Ticket) =>
  checks(row).some((clock) => clock.state === 'overdue' || clock.state === 'missed');
const assessed = (row: Ticket) => {
  const clocks = checks(row);
  return overdue(row) || (clocks.length > 0 && clocks.every((clock) => clock.state === 'met'));
};
const durationOf = (row: Ticket) => completionTime(row) - createdTime(row);

function defaultFilters(quarter = false) {
  const today = daysBack(0);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  const first = quarter ? Math.floor(month / 3) * 3 : month;
  const start = localDay(new Date(Date.UTC(year, first, 1, 12)).toISOString());
  const end = localDay(new Date(Date.UTC(year, first + (quarter ? 3 : 1), 0, 12)).toISOString());
  return {
    start,
    end,
    dates: [] as string[],
    compare: false,
    category: '',
    department: '',
    technician: '',
  };
}

function statistics(rows: Ticket[], end: number) {
  const completed = rows.filter((row) => completionTime(row) < end);
  const durations = completed
    .map(durationOf)
    .filter((duration) => Number.isFinite(duration) && duration >= 0);
  const scored = rows.filter(assessed);
  return {
    received: rows.length,
    closed: rows.filter((row) => closedTime(row) < end).length,
    working: rows.filter((row) => row['status'] === 'IN_PROGRESS').length,
    overdue: rows.filter(overdue).length,
    completion: rows.length ? (completed.length * 100) / rows.length : null,
    duration: durations.length
      ? durations.reduce((sum, value) => sum + value, 0) / durations.length
      : null,
    sla: scored.length
      ? (scored.filter((row) => !overdue(row)).length * 100) / scored.length
      : null,
  };
}

@Component({
  imports: [
    FilterToolbar,
    CustomSelect,
    UnifiedDatePicker,
    Translate,
    FormsModule,
    Loading,
    BaseDrawer,
    RouterLink,
    DataTable,
  ],
  templateUrl: './reports.html',
  styleUrl: './reports.css',
})
export class Reports {
  readonly i18n = inject(I18n);
  private readonly http = inject(HttpClient);
  private readonly workspace = inject(WorkspaceService);
  private readonly categoryService = inject(CategoryService);
  private readonly session = inject(Session);
  private readonly destroy = inject(DestroyRef);
  readonly ticketReference = ticketReference;
  readonly ticketStatus = ticketStatus;
  readonly tickets = signal<Ticket[] | null>(null);
  readonly categories = signal<Category[]>([]);
  readonly error = signal(false);
  readonly tab = signal<Topic>('category');
  readonly tabs = tabs;
  readonly columns = columns;
  readonly kpis: Measure[] = ['received', 'completion', 'duration', 'sla'];
  form = defaultFilters();
  mode: DateMode = 'range';
  private readonly summary = signal<Summary | null>(null);
  private readonly lookup = signal<{ department: Option[]; technician: Option[] } | null>(null);
  preset = 'month';
  readonly loading = signal(false);
  private request = 0;
  readonly applied = signal<Filters>(this.form);
  readonly invalid = signal(false);
  readonly exportScope = signal<'summary' | 'details'>('summary');
  readonly drill = signal<{ name: string; key: Measure; rows: Ticket[] } | null>(null);

  readonly options = computed(() => ({
    category: this.categories().map((row) => ({
      id: String(row.id),
      label: this.i18n.category(row),
    })),
    department: this.optionsFor('department'),
    technician: this.optionsFor('technician'),
  }));
  readonly dimensionOptions: Exclude<Topic, 'sla'>[] = ['department', 'category', 'technician'];
  readonly dimensionRows = computed(() => {
    const choice = this.applied();
    return (this.tickets() ?? []).filter((row) =>
      this.dimensionOptions.every((key) => !choice[key] || choice[key] === this.group(row, key).id),
    );
  });
  readonly range = computed(() => ({
    start: time(this.applied().start),
    end: time(this.applied().end) + dayMs,
  }));
  readonly cohort = computed(() => this.within(this.range().start, this.range().end));
  readonly total = computed(
    () => this.summary()?.total ?? statistics(this.cohort(), this.range().end),
  );
  readonly previous = computed(() => {
    if (this.summary()) return this.summary()!.previous;
    if (!this.applied().compare) return null;
    const { start, end } = this.range();
    return statistics(this.within(start - (end - start), start, end - start), start);
  });
  readonly groups = computed(() => {
    const items = new Map<string, { id: string; label: string; rows: Ticket[] }>();
    for (const row of this.cohort()) {
      const item = this.group(row, this.tab());
      const entry = items.get(item.id) ?? { ...item, rows: [] };
      entry.rows.push(row);
      items.set(item.id, entry);
    }
    return [...items.values()]
      .map((item) => ({
        ...item,
        stats:
          this.summary()?.groups[this.tab()][item.id] ?? statistics(item.rows, this.range().end),
      }))
      .sort(
        (a, b) =>
          b.stats.received - a.stats.received ||
          a.label.localeCompare(b.label, this.i18n.language()),
      );
  });
  readonly trend = computed(() => {
    const { start, end } = this.range();
    const days = (end - start) / dayMs;
    const stride = days <= 28 ? 1 : days <= 180 ? 7 : Math.ceil(days / 26);
    const step = stride * dayMs;
    const selected = this.applied().dates;
    const points = (
      selected.length
        ? selected.map(time)
        : Array.from({ length: Math.ceil(days / stride) }, (_, index) => start + index * step)
    ).map((at) => ({ at, received: 0, completed: 0 }));
    const buckets = new Map(points.map((point) => [point.at, point]));
    for (const ticket of this.dimensionRows()) {
      for (const [key, stamp] of [
        ['received', createdTime(ticket)],
        ['completed', completionTime(ticket)],
      ] as const) {
        if (stamp >= start && stamp < end) {
          const bucket = selected.length
            ? time(localDay(new Date(stamp).toISOString()))
            : start + Math.floor((stamp - start) / step) * step;
          const point = buckets.get(bucket);
          if (point) point[key]++;
        }
      }
    }
    return {
      points,
      max: Math.max(1, ...points.map((value) => Math.max(value.received, value.completed))),
    };
  });

  constructor() {
    this.load();
  }

  load() {
    this.error.set(false);
    this.loading.set(true);
    const request = ++this.request;
    const choice = this.applied();
    const demo = this.session.mode() === 'demo';
    const params = {
      start: choice.start,
      end: choice.end,
      ...(choice.dates.length ? { dates: choice.dates.join(',') } : {}),
      ...(choice.compare ? { compare: '1' } : {}),
      ...(choice.department ? { departmentId: choice.department } : {}),
      ...(choice.category ? { categoryId: choice.category } : {}),
      ...(choice.technician ? { assigneeId: choice.technician } : {}),
    };
    forkJoin({
      tickets: demo ? this.workspace.listAll('tickets') : of(null),
      summary: demo
        ? of(null)
        : this.http.get<ApiResponse<Summary>>('/api/v1/reports/summary', { params }),
      lookups: demo
        ? of(null)
        : this.http.get<ApiResponse<{ department: Option[]; technician: Option[] }>>(
            '/api/v1/reports/filters',
          ),
      categories: this.categoryService.listAll(),
    })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ tickets, summary, lookups, categories }) => {
          if (request !== this.request) return;
          this.categories.set(categories);
          this.lookup.set(lookups?.data ?? null);
          this.summary.set(summary?.data ?? null);
          this.tickets.set(summary?.data.rows ?? tickets ?? []);
          this.loading.set(false);
        },
        error: () => {
          if (request !== this.request) return;
          this.loading.set(false);
          this.error.set(true);
        },
      });
  }

  private within(start: number, end: number, shift = 0) {
    const dates = this.applied().dates;
    const days = new Set(dates.map(time));
    return this.dimensionRows().filter((row) => {
      const stamp = createdTime(row);
      if (!(stamp >= start && stamp < end)) return false;
      return !days.size || days.has(time(localDay(new Date(stamp + shift).toISOString())));
    });
  }

  private optionsFor(topic: 'technician' | 'department') {
    const initial = this.lookup()?.[topic] ?? [];
    const values = new Map(initial.map(({ id, label }) => [String(id), { id: String(id), label }]));
    values.set('0', {
      id: '0',
      label: this.i18n.text(topic === 'department' ? 'org_unassigned_unit' : 'unassigned'),
    });
    for (const row of this.tickets() ?? []) {
      const item = this.group(row, topic);
      if (!values.has(item.id)) values.set(item.id, item);
    }
    return [...values.values()].sort((a, b) =>
      a.label.localeCompare(b.label, this.i18n.language()),
    );
  }

  group(row: Ticket, topic: Topic): { id: string; label: string } {
    if (topic === 'category') {
      const id = String(row['categoryId']);
      const category = this.categories().find((item) => String(item.id) === id);
      return { id, label: category ? this.i18n.category(category) : '#' + id };
    }
    if (topic === 'department') {
      const label = String(row['requesterDepartment'] || this.i18n.text('org_unassigned_unit'));
      return { id: String(row['requesterUnitId'] ?? '0'), label };
    }
    if (topic === 'technician')
      return {
        id: String(row['assigneeId'] ?? '0'),
        label: String(
          row['assigneeName'] ||
            (row['assigneeId'] ? '#' + row['assigneeId'] : this.i18n.text('unassigned')),
        ),
      };
    const id = overdue(row)
      ? 'breached'
      : !checks(row).length
        ? 'none'
        : ['RESOLVED', 'CLOSED'].includes(String(row['status']))
          ? 'met'
          : 'open';
    return { id, label: this.i18n.text('report_sla_' + id) };
  }

  setPeriod(value: string) {
    this.preset = value;
    if (value === 'custom') return;
    const { start, end } = defaultFilters(value === 'quarter');
    this.form = { ...this.form, start, end, dates: [] };
    this.mode = 'range';
  }
  get pickedDays() {
    if (this.mode === 'multiple') return this.form.dates;
    return [this.form.start, ...(this.mode === 'range' ? [this.form.end] : [])].filter(Boolean);
  }

  setDates(days: string[]) {
    this.preset = 'custom';
    const [first = '', second = ''] = days;
    this.form.dates = this.mode === 'multiple' ? days : [];
    this.form.start = first;
    this.form.end =
      this.mode === 'single' ? first : this.mode === 'multiple' ? (days.at(-1) ?? '') : second;
  }

  apply() {
    const dates = this.mode === 'multiple' ? this.form.dates : [];
    const start = this.mode === 'multiple' ? dates[0] : this.form.start;
    const end = this.mode === 'multiple' ? dates.at(-1) : this.form.end;
    this.invalid.set(
      !start || !end || !Number.isFinite(time(start)) || !Number.isFinite(time(end)) || start > end,
    );
    if (start && end && !this.invalid()) {
      this.applied.set({ ...this.form, start, end, dates: [...dates] });
      this.load();
    }
  }
  reset() {
    this.form = defaultFilters();
    this.mode = 'range';
    this.preset = 'month';
    this.apply();
  }

  number(value: number) {
    return new Intl.NumberFormat(this.i18n.language(), { maximumFractionDigits: 1 }).format(value);
  }
  value(key: Measure, value: number | null) {
    if (value === null) return '—';
    if (key === 'completion' || key === 'sla') return this.number(value) + '%';
    if (key === 'duration') {
      const minutes = Math.round(value / 60000);
      return this.i18n.text('report_duration_format', {
        hours: Math.floor(minutes / 60),
        minutes: minutes % 60,
      });
    }
    return this.number(value);
  }
  date(stamp: number) {
    return new Intl.DateTimeFormat(this.i18n.language(), {
      day: '2-digit',
      month: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(stamp);
  }
  delta(key: Measure, value: number | null) {
    const prior = this.previous()?.[key];
    if (value === null || prior == null || prior === 0) return '—';
    const change = ((value - prior) / prior) * 100;
    return (change > 0 ? '+' : '') + this.number(change) + '%';
  }
  showDrill(drawer: HTMLDialogElement, name: string, key: Measure, rows: Ticket[]) {
    const end = this.range().end;
    const matching = rows.filter((row) => {
      switch (key) {
        case 'closed':
          return closedTime(row) < end;
        case 'working':
          return row['status'] === 'IN_PROGRESS';
        case 'overdue':
          return overdue(row);
        case 'completion':
        case 'duration':
          return completionTime(row) < end;
        case 'sla':
          return assessed(row) && !overdue(row);
        default:
          return true;
      }
    });
    this.drill.set({ name, key, rows: matching });
    drawer.showModal();
  }

  export(format: 'csv' | 'xlsx' | 'pdf', menu: HTMLElement) {
    menu.hidePopover();
    const summary = this.exportScope() === 'summary';
    const headings = summary
      ? ['report_tab_' + this.tab(), ...columns.map((key) => 'report_metric_' + key)]
      : [
          'report_ticket_code',
          'title',
          'request_category',
          'member_department',
          'tasks_assignee',
          'status',
          'report_created_on',
          'report_metric_duration',
        ];
    const measures = (stats: ReturnType<typeof statistics>) =>
      columns.map((key) =>
        stats[key] === null || ['duration', 'completion', 'sla'].includes(key)
          ? this.value(key, stats[key])
          : stats[key]!,
      );
    const rows: ExportRows = [
      headings.map((key) => this.i18n.text(key)),
      ...(summary
        ? [
            ...this.groups().map((item) => [item.label, ...measures(item.stats)]),
            [this.i18n.text('report_total'), ...measures(this.total())],
          ]
        : this.cohort().map((row) => [
            ticketReference(row),
            String(row['title']),
            this.group(row, 'category').label,
            this.group(row, 'department').label,
            this.group(row, 'technician').label,
            this.i18n.text(ticketStatus(row)?.label),
            localDay(row['createdAt']),
            this.value('duration', Number.isFinite(completionTime(row)) ? durationOf(row) : null),
          ])),
    ];
    if (format === 'pdf') {
      printDocument(this.i18n.text('reports_insights'), (doc) => {
        const period = doc.createElement('p');
        period.textContent = this.applied().start + ' – ' + this.applied().end;
        const table = doc.createElement('table');
        const header = table.createTHead().insertRow();
        for (const name of rows[0]) {
          const cell = doc.createElement('th');
          cell.textContent = String(name);
          header.append(cell);
        }
        const body = table.createTBody();
        for (const row of rows.slice(1)) {
          const line = body.insertRow();
          for (const value of row) line.insertCell().textContent = String(value);
        }
        doc.body.append(period, table);
      });
    } else
      downloadFile(
        format === 'xlsx' ? spreadsheet(rows) : csv(rows),
        'report-' + this.applied().end + '.' + format,
      );
  }
}
