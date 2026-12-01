import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient, HttpContext } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { auditTime, catchError, exhaustMap, firstValueFrom, merge, of, timer } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';
import { I18n, Translate, errorKey } from '../../core/i18n/i18n';
import { Session } from '../../core/auth/session';
import { Notifications } from '../notifications/notifications';

type ChatState = 'BOT' | 'WAITING' | 'HUMAN' | 'CLOSED';
interface Chat {
  id: number;
  requesterName: string;
  dispatcherName: string | null;
  state: ChatState;
  expiresAt: string;
  ticketId: number | null;
  ticketCode: string | null;
  rating: number | null;
  closeReason: 'IDLE' | 'DISPATCHER' | 'CONVERTED' | null;
}
interface Message {
  id: number;
  sender: 'REQUESTER' | 'DISPATCHER' | 'BOT' | 'SYSTEM';
  body: string;
  createdAt: string;
}
interface ChatDetail {
  session: Chat;
  messages: Message[];
  before: number | null;
}
const base = '/api/v1/live-support';

@Component({
  imports: [Translate, FormsModule, RouterLink, DatePipe],
  templateUrl: './live-support.html',
  styleUrl: './live-support.css',
})
export class LiveSupportPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  readonly dispatch = input(false);
  readonly transcript = input(false);
  readonly ticketId = input<string>();
  readonly session = inject(Session);
  private readonly i18n = inject(I18n);
  private readonly http = inject(HttpClient);
  private readonly notifications = inject(Notifications);
  private readonly destroy = inject(DestroyRef);
  readonly records = signal<Chat[]>([]);
  readonly selected = signal<number | null>(null);
  readonly detail = signal<ChatDetail | null>(null);
  readonly earlier = signal<Message[]>([]);
  readonly before = signal<number | null>(null);
  readonly categories = signal<{ id: number; name: string }[]>([]);
  readonly now = signal(Date.now());
  readonly error = signal('');
  readonly busy = signal(false);
  readonly loading = signal(true);
  readonly ready = computed(() => this.session.mode() === 'mysql');
  readonly current = computed(
    () => this.detail()?.session ?? this.records().find((chat) => chat.id === this.selected()),
  );
  readonly path = computed(() =>
    this.transcript() ? base + '/tickets/' + this.ticketId() : base + '/' + this.selected(),
  );
  readonly ticketPath = computed(() =>
    this.dispatch() ? '/admin-management/tickets' : '/help-center/tickets',
  );
  readonly idleWarning = computed(() => {
    const chat = this.current();
    return !!chat && chat.state !== 'CLOSED' && Date.parse(chat.expiresAt) - this.now() <= 120000;
  });
  body = '';
  title = '';
  categoryId = 0;

  ngOnInit() {
    if (!this.ready()) {
      this.loading.set(false);
      return;
    }
    if (this.dispatch()) {
      const id = Number(this.route.snapshot.queryParamMap.get('chat'));
      if (Number.isSafeInteger(id) && id > 0) this.selected.set(id);
      this.http
        .get<ApiResponse<{ id: number; name: string }[]>>('/api/v1/knowledge/categories')
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe({
          next: ({ data }) => this.categories.set(data),
          error: (error) => this.error.set(errorKey(error)),
        });
    }
    timer(0, 1000)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe(() => this.now.set(Date.now()));
    merge(timer(0, 7000), this.notifications.liveSupportChanges.pipe(auditTime(120)))
      .pipe(
        exhaustMap(() =>
          this.refresh().catch((error) => {
            this.error.set(errorKey(error));
            this.loading.set(false);
          }),
        ),
        catchError(() => of(undefined)),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe();
  }

  private async get<T>(path: string, page?: number) {
    return (
      await firstValueFrom(
        this.http.get<ApiResponse<T>>(path, {
          params: page ? { before: page } : {},
          context: new HttpContext().set(silentRequest, true),
        }),
      )
    ).data;
  }

  private async refresh() {
    if (!this.transcript()) {
      const records = await this.get<Chat[]>(base + (this.dispatch() ? '/queue' : ''));
      this.records.set(records);
      if (!this.selected() || !records.some((chat) => chat.id === this.selected()))
        this.resetSelection(records[0]?.id ?? null);
      const active = records.find((chat) => chat.id === this.selected());
      if (!active || (this.dispatch() && active.state === 'WAITING')) {
        this.loading.set(false);
        return;
      }
    }
    const path = this.path();
    const detail = await this.get<ChatDetail>(path);
    if (this.path() !== path) return;
    if (this.earlier().length) {
      const firstLatest = detail.messages[0]?.id ?? 0;
      const displaced = (this.detail()?.messages ?? []).filter(
        (message) => message.id < firstLatest,
      );
      this.earlier.update((previous) => [...previous, ...displaced]);
    } else this.before.set(detail.before);
    this.detail.set(detail);
    this.loading.set(false);
  }

  private resetSelection(id: number | null) {
    if (this.selected() === id) return;
    this.selected.set(id);
    this.detail.set(null);
    this.earlier.set([]);
    this.before.set(null);
    this.body = this.title = '';
    this.categoryId = 0;
  }

  select(id: number) {
    this.resetSelection(id);
    this.loading.set(true);
    void this.refresh().catch((error) => {
      this.error.set(errorKey(error));
      this.loading.set(false);
    });
  }

  start() {
    void this.mutate(async () => {
      const { data } = await firstValueFrom(
        this.http.post<ApiResponse<{ id: number }>>(base, { language: this.i18n.language() }),
      );
      this.resetSelection(data.id);
    });
  }

  action(
    action: 'handoff' | 'claim' | 'close' | 'messages' | 'rate' | 'convert',
    fields: object = {},
  ) {
    if (!this.selected()) return;
    const path = this.path();
    void this.mutate(async () => {
      await firstValueFrom(this.http.post(path + '/' + action, fields));
      if (action === 'messages') this.body = '';
    });
  }

  older() {
    const before = this.before();
    if (!before || this.busy()) return;
    const path = this.path();
    void this.mutate(async () => {
      const page = await this.get<ChatDetail>(path, before);
      if (this.path() !== path) return;
      this.earlier.update((previous) => [...page.messages, ...previous]);
      this.before.set(page.before);
    }, false);
  }

  private async mutate(write: () => Promise<void>, refresh = true) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await write();
      if (refresh) await this.refresh();
    } catch (error) {
      this.error.set(errorKey(error));
    } finally {
      this.busy.set(false);
    }
  }
}
