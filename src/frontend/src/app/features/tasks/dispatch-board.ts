import { FilterToolbar } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { PageStepper, pageOf } from '../../shared/ui/page-stepper';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { auditTime, finalize, forkJoin, merge, timer } from 'rxjs';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { ticketPriorities, ticketReference } from '../../shared/data/workspace-labels';
import { Row, TicketDetails } from '../../shared/data/workspace.types';
import { EntityMark } from '../../shared/ui/entity-mark';
import { Loading } from '../../shared/ui/loading';
import { Notifications } from '../notifications/notifications';
import { CategoryService } from '../categories/services/category.service';
import { QuickTicket } from '../workspace/quick-ticket';
import { TicketActions, type TicketIntent } from '../workspace/ticket-actions';
import { TicketQuickActions } from '../workspace/ticket-quick-actions';
import { catalogPaths } from '../categories/catalog';
import type { LinkedTicket, Task } from './tasks';

const columns = [
  { id: 'unassigned', label: 'unassigned' },
  { id: 'assigned', label: 'dispatch_assigned' },
  { id: 'working', label: 'tasks_status_DOING' },
  { id: 'done', label: 'tasks_status_DONE' },
] as const;
type Column = (typeof columns)[number]['id'];
type Ticket = Row & TicketDetails;
type Move = TicketIntent | 'start' | 'unassign' | 'claim';
const dragType = 'application/x-helpdesk-dispatch-ticket';

function boardStage(row: Ticket, dispatch: boolean): Column {
  if (!row['assigneeId'] && !['RESOLVED', 'CLOSED'].includes(String(row['status'])))
    return 'unassigned';
  if (dispatch && row['status'] === 'PENDING_CUSTOMER') return 'done';
  switch (row['status']) {
    case 'CLOSED':
    case 'RESOLVED':
      return 'done';
    case 'IN_PROGRESS':
    case 'PENDING_CUSTOMER':
      return 'working';
    default:
      return row['assigneeId'] ? 'assigned' : 'unassigned';
  }
}

const normalized = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/đ/g, 'd');

@Component({
  selector: 'app-dispatch-board',
  imports: [
    FilterToolbar,
    CustomSelect,
    PageStepper,
    Translate,
    FormsModule,
    QuickTicket,
    TicketQuickActions,
    TicketActions,
    EntityMark,
    Loading,
  ],
  templateUrl: './dispatch-board.html',
  styleUrls: ['./dispatch-board.css', './dispatch-card.css'],
  encapsulation: ViewEncapsulation.None,
})
export class DispatchBoard {
  readonly tasks = input.required<Task[]>();
  readonly members = input.required<{ id: number; fullName: string; role: string }[]>();
  readonly tasksLoading = input(false);
  readonly createTask = output<LinkedTicket>();
  private readonly workspace = inject(WorkspaceService);
  private readonly categories = inject(CategoryService);
  private readonly destroy = inject(DestroyRef);
  private readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly notifications = inject(Notifications);
  readonly rows = signal<Ticket[]>([]);
  readonly catalog = signal(new Map<number, string>());
  readonly busy = signal(false);
  readonly error = signal('');
  readonly moveError = signal('');
  readonly pending = signal<number | null>(null);
  readonly resolutionId = signal<number | null>(null);
  readonly dragged = signal<Ticket | null>(null);
  readonly over = signal<Column | null>(null);
  readonly reference = ticketReference;
  readonly priorities = ticketPriorities;
  readonly query = signal('');
  readonly assignee = signal<number | null>(null);
  readonly mine = signal(false);
  readonly priority = signal('');
  readonly now = signal(Date.now());
  readonly account = this.session.account;
  readonly technical = computed(() => this.session.hasRole('TECHNICIAN'));
  readonly dispatcher = computed(() => this.session.hasRole('DISPATCHER'));
  readonly deskScope = signal<'assigned' | 'queue' | null>(null);
  get agentCanCreate() {
    return this.session.can('task:edit') && !this.dispatcher();
  }
  canAddTask(row: Ticket) {
    return (
      this.agentCanCreate &&
      (!this.technical() ||
        (row['assigneeId'] === this.account()?.id &&
          ['NEW', 'IN_PROGRESS', 'PENDING_CUSTOMER'].includes(String(row['status']))))
    );
  }
  switchScope(scope: 'assigned' | 'queue') {
    this.deskScope.set(this.deskScope() === scope ? null : scope);
    this.resetPages();
  }
  private stage(row: Ticket) {
    return boardStage(row, this.dispatcher());
  }
  readonly names = computed(
    () => new Map(this.members().map((person) => [person.id, person.fullName])),
  );
  readonly technicians = computed(() => {
    const names = new Map(
      this.members()
        .filter((person) => person.role === 'TECHNICIAN')
        .map((person) => [person.id, person.fullName]),
    );
    for (const row of this.rows()) {
      if (typeof row['assigneeId'] === 'number' && typeof row['assigneeName'] === 'string') {
        names.set(row['assigneeId'], row['assigneeName']);
      }
    }
    return [...names]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, this.i18n.language()));
  });
  readonly taskStats = computed(() => {
    const stats = new Map<number, { done: number; total: number }>();
    for (const task of this.tasks()) {
      for (const ticket of task.tickets) {
        const count = stats.get(ticket.id) ?? { done: 0, total: 0 };
        count.total++;
        if (task.status === 'DONE') count.done++;
        stats.set(ticket.id, count);
      }
    }
    return stats;
  });
  readonly filtering = computed(() =>
    Boolean(this.query().trim() || this.assignee() != null || this.mine() || this.priority()),
  );
  readonly filtered = computed(() => {
    const query = normalized(this.query().trim());
    const assignee = this.mine() ? this.account()?.id : this.assignee();
    return this.rows().filter(
      (row) =>
        (assignee == null || row['assigneeId'] === assignee) &&
        (!this.dispatcher() || row['status'] !== 'RESOLVED') &&
        (!this.deskScope() ||
          (this.deskScope() === 'queue'
            ? !row['assigneeId']
            : row['assigneeId'] === this.account()?.id)) &&
        (!this.priority() || row['priority'] === this.priority()) &&
        (!query ||
          normalized(this.reference(row)).includes(query) ||
          normalized(String(row['code'] ?? '')).includes(query) ||
          normalized(String(row['title'] ?? '')).includes(query)),
    );
  });
  readonly columnPages = signal<Partial<Record<Column, number>>>({});
  readonly columns = computed(() =>
    columns.map((column) => ({
      ...column,
      label:
        column.id === 'unassigned' && this.technical()
          ? 'desk_department_queue'
          : column.id === 'done' && this.dispatcher()
            ? 'dispatch_waiting_info'
            : column.label,
      ...pageOf(
        this.filtered().filter((row) => this.stage(row) === column.id),
        this.columnPages()[column.id] ?? 1,
        5,
      ),
    })),
  );
  readonly allowedTargets = computed(() => {
    const row = this.dragged();
    return row ? columns.map(({ id }) => id).filter((id) => this.moveFor(row, id)) : [];
  });

  private loadAgain = false;

  constructor() {
    merge(this.notifications.ticketChanges, timer(30000, 30000))
      .pipe(auditTime(200), takeUntilDestroyed(this.destroy))
      .subscribe(() => this.load());
    timer(60000, 60000)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.now.set(Date.now()));
    this.load();
  }

  resetPages() {
    this.columnPages.set({});
  }
  moveColumn(column: Column, page: number) {
    this.columnPages.update((pages) => ({ ...pages, [column]: page }));
  }
  toggleMine() {
    this.mine.update((mine) => !mine);
    this.assignee.set(null);
    this.resetPages();
  }

  priorityLabel(value: unknown) {
    return ticketPriorities.find((item) => item.value === value)?.label;
  }

  timeLabel(row: Ticket) {
    const risk = [row.sla?.response, row.sla?.resolution]
      .filter((metric) => metric && ['open', 'near', 'overdue'].includes(metric.state))
      .sort((a, b) => Date.parse(a!.dueAt) - Date.parse(b!.dueAt))[0];
    if (this.stage(row) !== 'done') {
      if (!risk)
        return row.sla?.resolution?.state === 'paused'
          ? { text: this.i18n.text('desk_sla_paused'), tone: 'info' }
          : null;
      const sample = row.sla?.sampledAt ?? this.now();
      const window = risk.window;
      const elapsed = window
        ? Math.max(0, Math.min(this.now(), window.end) - Math.max(sample, window.start))
        : 0;
      const remaining = risk.remainingMs - elapsed;
      const late = risk.state === 'overdue' || this.now() > Date.parse(risk.dueAt);
      const minutes = Math.max(1, Math.ceil(Math.abs(remaining) / 60_000));
      const span =
        minutes >= 60
          ? this.i18n.text('desk_hours_minutes', {
              hours: Math.floor(minutes / 60),
              minutes: minutes % 60,
            })
          : this.i18n.text('sla_minutes_value', { minutes });
      return {
        text: this.i18n.text(late ? 'desk_sla_late' : 'desk_sla_remaining', { span }),
        tone: late ? 'danger' : 'warning',
      };
    }
    const elapsed = this.now() - Date.parse(String(row['createdAt'] ?? ''));
    if (!Number.isFinite(elapsed)) return null;
    const format = new Intl.RelativeTimeFormat(this.i18n.language(), {
      numeric: 'always',
      style: 'short',
    });
    if (elapsed < 60_000) return { text: this.i18n.text('desk_just_now'), tone: '' };
    const day = 86_400_000;
    const hour = 3_600_000;
    const [divisor, unit] =
      elapsed >= day
        ? ([day, 'day'] as const)
        : elapsed >= hour
          ? ([hour, 'hour'] as const)
          : ([60_000, 'minute'] as const);
    return { text: format.format(-Math.floor(elapsed / divisor), unit), tone: '' };
  }

  link(row: Row): LinkedTicket {
    return {
      id: row.id,
      code: String(row['code'] ?? row.id),
      title: String(row['title']),
      status: String(row['status']),
    };
  }

  private moveFor(row: Ticket, target: Column): Move | null {
    if (!this.account() || row.mergedInto || target === this.stage(row)) return null;
    const status = row['status'];
    const canAssign = this.session.can('ticket:assign');
    const canHandle =
      this.session.hasRole('TECHNICIAN') &&
      this.session.can('ticket:edit') &&
      row['assigneeId'] === this.account()?.id &&
      row.canProcess !== false;
    if (target === 'assigned' && !row['assigneeId']) {
      if (this.technical() && this.session.can('ticket:claim') && row.canClaim !== false)
        return 'claim';
      if (canAssign) return 'assign';
    }
    if (status === 'NEW') {
      if (target === 'unassigned' && canAssign && row['assigneeId']) return 'unassign';
      if (target === 'working' && canHandle) return 'start';
    }
    if (status === 'IN_PROGRESS' && target === 'done' && canHandle) return 'resolve';
    if (
      status === 'RESOLVED' &&
      target === 'working' &&
      row['requesterId'] === this.account()?.id &&
      this.session.can('ticket:close')
    )
      return 'reopen';
    return null;
  }

  canDrag(row: Ticket) {
    return this.pending() === null && columns.some(({ id }) => this.moveFor(row, id));
  }
  startDrag(event: DragEvent, row: Ticket) {
    if (
      !event.dataTransfer ||
      !this.canDrag(row) ||
      (event.target as Element).closest('app-ticket-quick-actions, .desk-task-add')
    ) {
      event.preventDefault();
      return;
    }
    this.moveError.set('');
    this.dragged.set(row);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData(dragType, String(row.id));
  }
  clearDrag() {
    this.dragged.set(null);
    this.over.set(null);
  }
  dragOver(event: DragEvent, column: Column) {
    if (!event.dataTransfer?.types.includes(dragType)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = this.allowedTargets().includes(column) ? 'move' : 'none';
    this.over.set(column);
  }
  leaveColumn(event: DragEvent, column: Column) {
    if (
      this.over() === column &&
      !(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)
    ) {
      this.over.set(null);
    }
  }
  drop(event: DragEvent, column: Column, preview: QuickTicket) {
    if (!event.dataTransfer?.types.includes(dragType)) return;
    event.preventDefault();
    const row = this.dragged();
    this.clearDrag();
    if (!row || Number(event.dataTransfer.getData(dragType)) !== row.id || this.pending() !== null)
      return;
    const move = this.moveFor(row, column);
    if (!move) {
      if (column !== this.stage(row)) this.moveError.set('desk_move_unavailable');
      return;
    }
    this.perform(row, move, preview);
  }

  quickMove(row: Ticket) {
    if (this.moveFor(row, 'assigned') === 'claim') return 'claim';
    return this.moveFor(row, 'working') === 'start'
      ? 'start'
      : this.moveFor(row, 'done') === 'resolve'
        ? 'resolve'
        : null;
  }
  openResolution(event: MouseEvent, row: Ticket, panel: HTMLElement) {
    const button = event.currentTarget as HTMLButtonElement;
    const box = button.getBoundingClientRect();
    const width = Math.min(440, innerWidth - 24);
    panel.style.width = width + 'px';
    panel.style.left = Math.max(12, Math.min(box.right - width, innerWidth - width - 12)) + 'px';
    panel.style.top = Math.max(12, Math.min(box.bottom + 6, innerHeight * 0.33)) + 'px';
    this.resolutionId.set(row.id);
    panel.showPopover({ source: button });
  }

  perform(row: Ticket, move: Move, preview: QuickTicket) {
    if (this.pending() !== null) return;
    if (move === 'assign' || move === 'resolve' || move === 'reopen') {
      preview.open(row.id, move);
      return;
    }
    this.pending.set(row.id);
    this.workspace
      .ticketAction(
        row.id,
        Number(row['version']),
        move === 'unassign' ? 'routing' : move === 'claim' ? 'claim' : 'transitions',
        move === 'unassign'
          ? { assigneeId: null, unitId: null }
          : move === 'claim'
            ? {}
            : { toStatus: 'IN_PROGRESS' },
      )
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(null)),
      )
      .subscribe({
        next: ({ data }) => this.replace(data),
        error: (error) => {
          this.moveError.set(errorKey(error));
          if (error.status === 409) this.load();
        },
      });
  }

  replace(row: Ticket) {
    this.rows.update((rows) => rows.map((item) => (item.id === row.id ? row : item)));
    this.load();
  }

  load() {
    if (this.busy()) {
      this.loadAgain = true;
      return;
    }
    this.busy.set(true);
    this.error.set('');
    forkJoin({
      rows: this.workspace.listAll('tickets', { work: 1 }),
      categories: this.categories.listAll(),
    })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          this.busy.set(false);
          if (this.loadAgain && !this.destroy.destroyed) {
            this.loadAgain = false;
            this.load();
          }
        }),
      )
      .subscribe({
        next: ({ rows, categories }) => {
          this.rows.set([...rows].sort((a, b) => b.id - a.id));
          this.catalog.set(
            new Map(
              catalogPaths(categories, (item) => this.i18n.category(item)).map(({ row, path }) => [
                row.id,
                path,
              ]),
            ),
          );
          this.now.set(Date.now());
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
