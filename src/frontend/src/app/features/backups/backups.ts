import { TableToolbar } from '../../shared/ui/work-surfaces';
import { CustomSelect } from '../../shared/ui/custom-select';
import { ConfirmDialogs } from '../../shared/ui/confirm-modal';
import { BackupDetailModal } from './backup-detail-modal';
import { DropdownMenu } from '../../shared/ui/dropdown-menu';
import { DataTable } from '../../shared/ui/data-table';
import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { catchError, EMPTY, exhaustMap, filter, finalize, fromEvent, merge, Subject, timer } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { silentRequest } from '../../core/http/network-progress';
import { BackupJob, BackupScheduler, backupsUrl as url } from './backup-scheduler';

interface ScheduleOptions {
  enabled: boolean;
  intervalMinutes: number;
}

interface Schedule extends ScheduleOptions {
  nextAt: string | null;
}

interface BackupIndex {
  jobs: BackupJob[];
  schedule: Schedule;
}

@Component({
  imports: [
    TableToolbar,
    CustomSelect,
    DataTable,
    DatePipe,
    DecimalPipe,
    FormsModule,
    Translate,
    DropdownMenu,
    BackupDetailModal,
  ],
  templateUrl: './backups.html',
})
export class BackupPage {
  private readonly http = inject(HttpClient);
  private readonly scheduler = inject(BackupScheduler);
  private readonly destroy = inject(DestroyRef);
  private readonly refreshRequests = new Subject<void>();
  readonly index = signal<BackupIndex | null>(null);
  readonly draft = signal<ScheduleOptions | null>(null);
  readonly schedule = computed(() => this.draft() ?? this.index()?.schedule);
  readonly working = computed(() =>
    this.index()?.jobs.find((job) => ['queued', 'collecting', 'packing'].includes(job.status)),
  );
  readonly lastSuccess = computed(() =>
    this.index()?.jobs.find((job) => job.status === 'completed'),
  );
  readonly pending = signal(false);
  private readonly confirms = inject(ConfirmDialogs);
  private readonly injector = inject(Injector);
  private readonly detail = viewChild.required(BackupDetailModal);
  private readonly detailId = signal<string | null>(null);
  readonly detailRecord = computed(
    () => this.index()?.jobs.find((job) => job.id === this.detailId()) ?? null,
  );
  readonly archiving = signal(false);

  openDetail(job: BackupJob) {
    this.detailId.set(job.id);
    afterNextRender(() => this.detail().open(), { injector: this.injector });
  }

  clearDetail() {
    this.detailId.set(null);
  }

  async archive(job: BackupJob) {
    const confirmed = await this.confirms.ask({
      title: 'backup_archive_action',
      message: 'backup_archive_confirm',
      accept: 'backup_archive_action',
      danger: true,
    });
    if (!confirmed || this.archiving()) return;
    this.archiving.set(true);
    this.actionError.set(false);
    this.http
      .delete(url + '/' + encodeURIComponent(job.id))
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.archiving.set(false)),
      )
      .subscribe({
        next: () => {
          if (this.detailId() === job.id) this.detail().close();
          this.index.update(
            (index) => index && { ...index, jobs: index.jobs.filter((row) => row.id !== job.id) },
          );
          this.refresh();
        },
        error: () => this.actionError.set(true),
      });
  }
  readonly restoreStatus = signal('');
  readonly restoring = signal(false);
  readonly systemError = signal(false);
  readonly actionError = signal(false);
  readonly saved = signal(false);
  readonly intervals = [30, 60, 180, 360, 1440];

  constructor() {
    let lastCheck = 0;
    const poll = timer(0, 2000).pipe(filter(() =>
      !document.hidden && (!!this.working() || Date.now() - lastCheck >= 30000)));
    const foreground = fromEvent(document, 'visibilitychange').pipe(filter(() => !document.hidden));
    merge(poll, foreground, this.refreshRequests, this.scheduler.started)
      .pipe(
        exhaustMap(() => {
          lastCheck = Date.now();
          return this.http
            .get<ApiResponse<BackupIndex>>(url, {
              context: new HttpContext().set(silentRequest, true),
            })
            .pipe(
              catchError(() => {
                this.systemError.set(true);
                return EMPTY;
              }),
            );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe(({ data }) => {
        this.index.set(data);
        this.systemError.set(false);
      });
  }

  setEnabled(enabled: boolean) {
    const schedule = this.schedule();
    if (schedule) this.draft.set({ enabled, intervalMinutes: schedule.intervalMinutes });
    this.saved.set(false);
  }

  setInterval(intervalMinutes: number) {
    const schedule = this.schedule();
    if (schedule) this.draft.set({ enabled: schedule.enabled, intervalMinutes });
    this.saved.set(false);
  }

  saveSchedule() {
    const schedule = this.draft();
    if (!schedule || this.pending()) return;
    this.pending.set(true);
    this.actionError.set(false);
    this.http
      .put<ApiResponse<Schedule>>(url + '/schedule', schedule)
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: ({ data }) => {
          this.index.update((index) => (index ? { ...index, schedule: data } : index));
          this.draft.set(null);
          this.saved.set(true);
          if (data.enabled) this.scheduler.checkNow();
        },
        error: () => this.actionError.set(true),
      });
  }

  start() {
    if (this.pending() || this.working()) return;
    this.pending.set(true);
    this.actionError.set(false);
    this.http
      .post<ApiResponse<BackupJob>>(url, {})
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.pending.set(false)),
      )
      .subscribe({
        next: ({ data }) => {
          this.index.update((index) =>
            index
              ? {
                  ...index,
                  jobs: index.jobs.some((job) => job.id === data.id)
                    ? index.jobs
                    : [data, ...index.jobs],
                }
              : index,
          );
          this.refresh();
        },
        error: () => this.actionError.set(true),
      });
  }

  async askRestore(job: BackupJob) {
    if (this.restoring() || this.working()) return;
    const confirmed = await this.confirms.ask({
      title: 'backup_restore_confirm',
      message: 'backup_restore_details',
      accept: 'backup_restore',
    });
    if (!confirmed || this.restoring() || this.working()) return;
    this.restoring.set(true);
    this.restoreStatus.set('backup_restoring');
    this.http
      .post(url + '/' + encodeURIComponent(job.id) + '/restore', { confirmed: true })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.restoring.set(false)),
      )
      .subscribe({
        next: () => {
          this.restoreStatus.set('backup_restored');
          this.refresh();
        },
        error: (error) => {
          this.restoreStatus.set(errorKey(error));
          this.refresh();
        },
      });
  }

  refresh() {
    this.refreshRequests.next();
  }

  downloadUrl(id: string) {
    return url + '/' + encodeURIComponent(id) + '/download';
  }
}
