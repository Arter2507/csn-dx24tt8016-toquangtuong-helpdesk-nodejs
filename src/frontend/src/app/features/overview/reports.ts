import { HttpClient, HttpContext } from '@angular/common/http';
import { FilterToolbar, TableToolbar } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, of, Subscription } from 'rxjs';
import { silentRequest } from '../../core/http/network-progress';
import { ApiResponse } from '../../core/http/api-response';
import { UnifiedDatePicker } from '../../shared/date/unified-date-picker';
import { DateRangePreset, resolveDateRangePreset } from '../../shared/date/date-range-preset';
import { I18n, Translate } from '../../core/i18n/i18n';
import { DataTable } from '../../shared/ui/data-table';
import { Loading } from '../../shared/ui/loading';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { downloadFile, printDocument } from '../../shared/ui/file-export';
import { ticketReference, ticketStatus } from '../../shared/data/workspace-labels';
import { Row, TicketDetails } from '../../shared/data/workspace.types';
import { CategoryService } from '../categories/services/category.service';
import { Category } from '../categories/interfaces/category';
import { localDay } from './pages';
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

const defaultPeriod: DateRangePreset = 'this-month';
type PeriodOption = {
  key: DateRangePreset;
  label: string;
  params?: Record<string, number>;
  compactLabel?: string;
};
const periodGroups: { label: string; options: PeriodOption[]; grid?: boolean }[] = [
  {
    label: 'report_period_current',
    options: [
      { key: 'today', label: 'today' },
      { key: 'last-7-days', label: 'last_7_days' },
      { key: 'last-30-days', label: 'last_30_days' },
      { key: 'this-week', label: 'this_week' },
      { key: 'this-month', label: 'date_this_month' },
      { key: 'year-to-date', label: 'report_year_to_date' },
      { key: 'this-year', label: 'date_this_year' },
    ],
  },
  {
    label: 'report_period_previous',
    options: [
      { key: 'last-week', label: 'report_last_week' },
      { key: 'last-month', label: 'date_prev_month' },
      { key: 'last-year', label: 'date_prev_year' },
    ],
  },
  {
    label: 'report_period_quarters',
    options: [1, 2, 3, 4].map<PeriodOption>(quarter => ({
      key: `quarter-${quarter}`,
      label: 'report_period_quarter_months',
      compactLabel: 'report_period_quarter',
      params: { quarter, first: quarter * 3 - 2, last: quarter * 3 },
    })),
  },
  {
    label: 'report_period_months',
    grid: true,
    options: Array.from({ length: 12 }, (_, index): PeriodOption => ({
      key: `month-${index + 1}`,
      label: 'report_period_month',
      params: { month: index + 1 },
    })),
  },
];

function defaultFilters() {
  return {
    ...resolveDateRangePreset(defaultPeriod),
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
    TableToolbar,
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
  private readonly categoryService = inject(CategoryService);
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
  readonly periodGroups = periodGroups;
  private readonly periodOptions = periodGroups.flatMap(group => group.options);
  form = defaultFilters();
  private readonly summary = signal<Summary | null>(null);
  private readonly lookup = signal<{ department: Option[]; technician: Option[] } | null>(null);
  preset: DateRangePreset | 'custom' = defaultPeriod;
  pickedDays: string[] = [];
  readonly loading = signal(false);
  private request?: Subscription;
  private filterTimer?: ReturnType<typeof setTimeout>;
  readonly applied = signal<Filters>(this.form);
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
    this.destroy.onDestroy(() => clearTimeout(this.filterTimer));
    this.load();
  }

  load() {
    clearTimeout(this.filterTimer);
    this.request?.unsubscribe();
    this.error.set(false);
    this.loading.set(true);
    const choice = { ...this.form, dates: [...this.form.dates] };
    const context = new HttpContext().set(silentRequest, true);
    const params = {
      start: choice.start,
      end: choice.end,
      ...(choice.dates.length ? { dates: choice.dates.join(',') } : {}),
      ...(choice.compare ? { compare: '1' } : {}),
      ...(choice.department ? { departmentId: choice.department } : {}),
      ...(choice.category ? { categoryId: choice.category } : {}),
      ...(choice.technician ? { assigneeId: choice.technician } : {}),
    };
    this.request = forkJoin({
      summary: this.http.get<ApiResponse<Summary>>('/api/v1/reports/summary', { params, context }),
      lookups:
        this.lookup()
          ? of(null)
          : this.http.get<ApiResponse<{ department: Option[]; technician: Option[] }>>(
              '/api/v1/reports/filters',
              { context },
            ),
      categories: this.tickets() ? of(this.categories()) : this.categoryService.listAll(),
    })
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: ({ summary, lookups, categories }) => {
          this.applied.set(choice);
          this.categories.set(categories);
          if (lookups) this.lookup.set(lookups.data);
          this.summary.set(summary.data);
          this.tickets.set(summary.data.rows);
          this.loading.set(false);
        },
        error: () => {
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

  periodText() {
    const option = this.periodOptions.find(({ key }) => key === this.preset);
    const label = option
      ? this.i18n.text(option.compactLabel ?? option.label, option.params)
      : this.i18n.text('report_custom_period');
    const { start, end } = this.form;
    const crossYear = start.slice(0, 4) !== end.slice(0, 4);
    const date = (value: string) => (crossYear ? value : value.slice(5)).split('-').reverse().join('/');
    return label + ' (' + (start === end ? date(start) : date(start) + ' – ' + date(end)) + ')';
  }

  setPeriod(value: DateRangePreset | 'custom') {
    this.preset = value;
    if (value === 'custom') return;
    this.pickedDays = [];
    this.form = { ...this.form, ...resolveDateRangePreset(value), dates: [] };
    this.load();
  }

  setBoundary(boundary: 'start' | 'end', value: string | undefined) {
    if (!value) return;
    const start = boundary === 'start' || value < this.form.start ? value : this.form.start;
    const end = boundary === 'end' || value > this.form.end ? value : this.form.end;
    this.preset = 'custom';
    this.pickedDays = [];
    this.form = { ...this.form, start, end, dates: [] };
    this.load();
  }

  commitPickedDays(changed: boolean, removed = false) {
    if (!changed) return;
    const dates = [...this.pickedDays];
    this.preset = 'custom';
    this.form = {
      ...this.form,
      start: dates[0] ?? this.form.start,
      end: dates.at(-1) ?? this.form.end,
      dates,
    };
    this.refresh(removed);
  }

  private refresh(removed: boolean) {
    clearTimeout(this.filterTimer);
    if (removed) {
      this.request?.unsubscribe();
      this.loading.set(true);
      this.filterTimer = setTimeout(() => this.load(), 250);
    } else {
      this.load();
    }
  }

  reset() {
    this.form = defaultFilters();
    this.preset = defaultPeriod;
    this.pickedDays = [];
    this.load();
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

  positionExport(event: Event, trigger: HTMLElement, menu: HTMLElement) {
    if ((event as ToggleEvent).newState !== 'open') return;
    const { bottom, right } = trigger.getBoundingClientRect();
    menu.style.setProperty('--report-anchor-top', bottom + 8 + 'px');
    menu.style.setProperty('--report-anchor-right', document.documentElement.clientWidth - right + 'px');
  }

  readonly exportFormat = signal<'csv' | 'xlsx' | 'pdf'>('xlsx');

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
