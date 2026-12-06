import { TableToolbar } from '../../shared/ui/work-surfaces';
import { UnifiedDatePicker } from '../../shared/date/unified-date-picker';
import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { CustomSelect } from '../../shared/ui/custom-select';
import { PageStepper, pageOf } from '../../shared/ui/page-stepper';
import { BaseDrawer } from '../../shared/ui/base-drawer';
import { DropdownMenu } from '../../shared/ui/dropdown-menu';
import { DataTable } from '../../shared/ui/data-table';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { HttpClient, httpResource } from '@angular/common/http';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChild,
  ElementRef,
  ViewEncapsulation,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { auditTime, finalize, merge, timer } from 'rxjs';
import { Translate, I18n, errorKey } from '../../core/i18n/i18n';
import { ApiResponse } from '../../core/http/api-response';
import { calendarDay, calendarMonth } from '../../shared/date/calendar-date';
import { Session } from '../../core/auth/session';
import { DispatchBoard } from './dispatch-board';
import { formatTicketCode, ticketStatuses } from '../../shared/data/workspace-labels';
import { Notifications } from '../notifications/notifications';
import { EntityMark } from '../../shared/ui/entity-mark';
import { ticketPriorities } from '../../shared/data/workspace-labels';

type Status = 'TODO' | 'DOING' | 'DONE';
type Priority = (typeof ticketPriorities)[number]['value'];
interface ChecklistItem {
  title: string;
  done: boolean;
}
type View = 'board' | 'calendar' | 'table' | 'dispatch';
interface TaskData {
  title: string;
  description: string;
  status: Status;
  assigneeId: number | null;
  dueDate: string | null;
  priority: Priority;
  checklist: ChecklistItem[];
  personal: boolean;
}
export interface Task extends TaskData {
  id: number;
  version: number;
  canEdit: boolean;
  tickets: LinkedTicket[];
}
export interface LinkedTicket {
  id: number;
  title: string;
  code: string;
  status: string;
}
interface Member {
  id: number;
  fullName: string;
  role: string;
  hasAvatar?: boolean;
}
const url = '/api/v1/tasks';
const empty = (): TaskData => ({
  title: '',
  description: '',
  status: 'TODO',
  assigneeId: null,
  dueDate: null,
  priority: 'MEDIUM',
  checklist: [],
  personal: false,
});
@Component({
  imports: [
    TableToolbar,
    UnifiedDatePicker,
    CustomSelect,
    DataTable,
    DatePipe,
    NgTemplateOutlet,
    FormsModule,
    Translate,
    DispatchBoard,
    RouterLink,
    BaseDrawer,
    DropdownMenu,
    PageStepper,
    EntityMark,
  ],
  templateUrl: './tasks.html',
  styleUrls: ['./agent-desk.css', './task-editor.css'],
  encapsulation: ViewEncapsulation.None,
})
export class TasksPage {
  private readonly confirms = inject(ConfirmDialogs);
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly session = inject(Session);
  readonly technical = computed(() => this.session.hasRole('TECHNICIAN'));
  readonly dispatcher = computed(() => this.session.hasRole('DISPATCHER'));
  readonly canManageTasks = computed(() => !this.dispatcher() && this.session.can('task:list'));
  readonly canCreate = computed(() => this.canManageTasks() && this.session.can('task:edit'));
  private readonly notifications = inject(Notifications);
  private readonly editor = viewChild<ElementRef<HTMLDialogElement>>('editor');
  readonly i18n = inject(I18n);
  readonly dispatch = viewChild(DispatchBoard);
  readonly tasks = signal<Task[]>([]);
  readonly members = signal<Member[]>([]);
  readonly loading = signal(true);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly editError = signal('');
  readonly views = computed<View[]>(() =>
    this.canManageTasks() ? ['dispatch', 'board', 'calendar', 'table'] : ['dispatch'],
  );
  readonly view = signal<View>(
    this.canManageTasks() && this.route.snapshot.queryParamMap.get('view') === 'calendar'
      ? 'calendar'
      : 'dispatch',
  );
  readonly states: Status[] = ['TODO', 'DOING', 'DONE'];
  readonly sizes = [5, 10, 20];
  readonly pageSize = signal(10);
  readonly page = signal(1);
  readonly table = computed(() => pageOf(this.tasks(), this.page(), this.pageSize()));
  readonly columnPages = signal<Partial<Record<Status, number>>>({});
  readonly columns = computed(() =>
    this.states.map((status) => ({
      status,
      ...pageOf(
        this.tasks().filter((task) => task.status === status),
        this.columnPages()[status] ?? 1,
        5,
      ),
    })),
  );

  moveColumn(status: Status, page: number) {
    this.columnPages.update((pages) => ({ ...pages, [status]: page }));
  }
  readonly today = calendarDay.format(new Date());
  readonly month = signal(calendarMonth(this.today));
  readonly weekDays = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  readonly calendar = computed(() => {
    const month = this.month();
    const first = (month.getUTCDay() + 6) % 7;
    const days = new Date(
      Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0),
    ).getUTCDate();
    return Array.from({ length: Math.ceil((first + days) / 7) * 7 }, (_, index) => {
      const offset = index - first + 1;
      const date = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), offset, 12));
      const key = calendarDay.format(date);
      return {
        date,
        key,
        inMonth: offset >= 1 && offset <= days,
        tasks: this.tasks().filter((task) => task.dueDate === key),
      };
    });
  });
  readonly over = signal<Status | null>(null);
  readonly editing = signal<Task | null>(null);
  readonly pickerOpen = signal(false);
  readonly ticketSearch = signal('');
  readonly links = signal<LinkedTicket[]>([]);
  readonly ticketSuggestions = httpResource<ApiResponse<LinkedTicket[]>>(() =>
    this.pickerOpen()
      ? { url: url + '/tickets', params: { q: this.ticketSearch().trim().slice(0, 100) } }
      : undefined,
  );
  readonly formatCode = formatTicketCode;
  readonly statusLabel = (value: string) =>
    ticketStatuses.find((status) => status.value === value)?.label ?? '';
  private loadInFlight = false;
  private linkedTask = Number(this.route.snapshot.queryParamMap.get('task'));
  draft = empty();
  dateText = '';
  readonly priorities = ticketPriorities;
  private reminderDate = this.route.snapshot.queryParamMap.get('reminder');

  constructor() {
    this.load();
    if (this.session.mode() === 'mysql') {
      merge(this.notifications.ticketChanges, timer(30000, 30000))
        .pipe(auditTime(250), takeUntilDestroyed(this.destroy))
        .subscribe(() => {
          if (!this.loading() && !this.pending()) this.load();
        });
    }
  }

  refresh() {
    this.load();
    this.dispatch()?.load();
  }

  load() {
    if (this.loadInFlight) return;
    this.loadInFlight = true;
    this.loading.set(true);
    this.error.set('');
    this.http
      .get<ApiResponse<{ tasks: Task[]; members: Member[] }>>(url)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => {
          this.loadInFlight = false;
          this.loading.set(false);
        }),
      )
      .subscribe({
        next: ({ data }) => {
          this.tasks.set(data.tasks);
          this.members.set(data.members);
          if (this.reminderDate) {
            const date = this.reminderDate;
            this.reminderDate = null;
            if (
              /^\d{4}-\d{2}-\d{2}$/.test(date) &&
              this.parseDate(this.displayDate(date)) === date
            ) {
              this.month.set(calendarMonth(date));
              this.open(null, date, undefined, this.session.account()?.id ?? null);
            }
            void this.router.navigate([], {
              relativeTo: this.route,
              queryParams: { reminder: null },
              queryParamsHandling: 'merge',
              replaceUrl: true,
            });
          } else if (this.linkedTask) {
            const linked = data.tasks.find((task) => task.id === this.linkedTask);
            this.linkedTask = 0;
            if (linked) {
              if (linked.dueDate) this.month.set(calendarMonth(linked.dueDate));
              this.open(linked);
            } else {
              this.error.set('task_not_found');
              this.clearTaskLink();
            }
          }
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }

  memberName(id: number | null) {
    return (
      this.members().find((member) => member.id === id)?.fullName ??
      (id ? '#' + id : this.i18n.text('unassigned'))
    );
  }

  private originalDraft = '';
  readonly dirty = () => this.originalDraft !== this.draftSnapshot();

  private draftSnapshot() {
    return JSON.stringify([this.draft, this.dateText, this.links().map((ticket) => ticket.id)]);
  }

  openById(id: number) {
    const task = this.tasks().find((item) => item.id === id);
    if (task) this.open(task);
  }

  open(
    task: Task | null = null,
    dueDate: string | null = null,
    ticket?: LinkedTicket,
    assigneeId: number | null = null,
  ) {
    if (!task && !this.canCreate()) return;
    this.editing.set(task);
    this.draft = task
      ? {
          title: task.title,
          description: task.description,
          status: task.status,
          assigneeId: task.assigneeId,
          dueDate: task.dueDate,
          priority: task.priority ?? 'MEDIUM',
          personal: Boolean(task.personal),
          checklist: (task.checklist ?? []).map((item) => ({ ...item })),
        }
      : { ...empty(), dueDate, assigneeId, personal: assigneeId !== null };
    if (this.technical()) this.draft.assigneeId = this.session.account()?.id ?? null;
    this.dateText = this.displayDate(this.draft.dueDate);
    this.editError.set('');
    this.links.set(task?.tickets ?? (ticket ? [ticket] : []));
    this.ticketSearch.set('');
    this.pickerOpen.set(false);
    this.originalDraft = this.draftSnapshot();
    this.editor()?.nativeElement.showModal();
  }

  openForTicket(ticket: LinkedTicket) {
    this.open(null, null, ticket);
  }

  addTicket(ticket: LinkedTicket) {
    if (this.links().length < 20 && !this.links().some((row) => row.id === ticket.id)) {
      this.links.update((rows) => [...rows, ticket]);
    }
  }

  isLinked(id: number) {
    return this.links().some((ticket) => ticket.id === id);
  }

  displayDate(date: string | null) {
    return date ? date.slice(8, 10) + '/' + date.slice(5, 7) + '/' + date.slice(0, 4) : '';
  }
  parseDate(text: string) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
    if (!match) return null;
    const iso = match[3] + '-' + match[2] + '-' + match[1];
    const date = new Date(iso + 'T00:00:00Z');
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso ? iso : null;
  }
  pickDate(iso: string) {
    this.draft.dueDate = iso || null;
    this.dateText = this.displayDate(iso);
    this.editError.set('');
  }
  avatarFor(id: number | null) {
    return this.members().find((member) => member.id === id)?.hasAvatar
      ? '/api/v1/users/' + id + '/avatar'
      : '';
  }
  async duplicate(task: Task) {
    if (this.pending() || !task.canEdit) return;
    if (this.dirty() && !(await this.confirms.discard())) return;
    this.editing.set(null);
    this.draft = {
      ...empty(),
      title: this.i18n.text('task_copy_title', { title: task.title }).slice(0, 160),
      description: task.description,
      priority: task.priority,
      personal: task.personal,
      assigneeId: this.technical()
        ? (this.session.account()?.id ?? null)
        : task.personal
          ? task.assigneeId
          : null,
      checklist: task.checklist.map((item) => ({ ...item, done: false })),
    };
    this.dateText = '';
    this.links.set([...task.tickets]);
    this.ticketSearch.set('');
    this.pickerOpen.set(false);
    this.editError.set('');
    this.originalDraft = JSON.stringify([empty(), '', []]);
  }
  async archive(task: Task) {
    if (
      !task.canEdit ||
      this.pending() ||
      !(await this.confirms.ask({
        title: 'task_delete',
        message: 'task_delete_confirm',
        params: { title: task.title },
        accept: 'delete_action',
        danger: true,
      }))
    )
      return;
    this.pending.set(true);
    this.editError.set('');
    this.http
      .delete(url + '/' + task.id, { body: { version: task.version } })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: () => {
          this.tasks.update((rows) => rows.filter((row) => row.id !== task.id));
          this.close();
        },
        error: (error) => this.editError.set(errorKey(error)),
      });
  }

  removeTicket(id: number) {
    this.links.update((rows) => rows.filter((row) => row.id !== id));
  }

  close() {
    this.editor()?.nativeElement.close();
  }

  clearTaskLink() {
    this.pickerOpen.set(false);
    if (!this.route.snapshot.queryParamMap.has('task')) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { task: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  moveMonth(offset: number) {
    this.month.update(
      (month) => new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, 1, 12)),
    );
  }

  goToToday() {
    this.month.set(calendarMonth(this.today));
  }

  startDrag(event: DragEvent, task: Task) {
    if (!task.canEdit || !event.dataTransfer) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-tram-meo-task', String(task.id));
  }

  dragOver(event: DragEvent, status: Status) {
    if (!event.dataTransfer?.types.includes('application/x-tram-meo-task')) return;
    event.preventDefault();
    this.over.set(status);
  }

  drop(event: DragEvent, status: Status) {
    event.preventDefault();
    this.over.set(null);
    const id = Number(event.dataTransfer?.getData('application/x-tram-meo-task'));
    const task = this.tasks().find((item) => item.id === id);
    if (task?.canEdit && task.status !== status) this.updateStatus(task, status);
  }

  toggleDone(event: Event, task: Task) {
    const checkbox = event.target as HTMLInputElement;
    this.updateStatus(task, checkbox.checked ? 'DONE' : 'TODO', checkbox);
  }

  updateStatus(task: Task, status: Status, checkbox?: HTMLInputElement) {
    if (!task.canEdit || this.pending() || status === task.status) return;
    this.persist(task, { status }, false, checkbox);
  }

  save() {
    const task = this.editing();
    if (this.pending() || (task && !task.canEdit) || !this.draft.title.trim()) return;
    const dueDate = this.parseDate(this.dateText.trim());
    if (this.dateText.trim() && !dueDate) {
      this.editError.set('task_invalid_date');
      return;
    }
    this.persist(
      task,
      {
        ...this.draft,
        checklist: this.draft.checklist.filter((item) => item.title.trim()),
        dueDate,
        ticketIds: this.links().map((row) => row.id),
      },
      true,
    );
  }

  private persist(
    task: Task | null,
    { personal, ...changes }: Partial<TaskData> & { ticketIds?: number[] },
    dialog: boolean,
    checkbox?: HTMLInputElement,
  ) {
    this.pending.set(true);
    const errorMessage = dialog ? this.editError : this.error;
    errorMessage.set('');
    const request = task
      ? this.http.patch<ApiResponse<Task>>(url + '/' + task.id, {
          ...changes,
          version: task.version,
        })
      : this.http.post<ApiResponse<Task>>(url, { ...changes, personal });
    request
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: ({ data }) => {
          this.tasks.update((rows) =>
            task ? rows.map((row) => (row.id === data.id ? data : row)) : [data, ...rows],
          );
          if (dialog) this.close();
        },
        error: (error) => {
          if (checkbox) checkbox.checked = task?.status === 'DONE';
          errorMessage.set(errorKey(error));
          if (error.status === 409) this.load();
        },
      });
  }
}
