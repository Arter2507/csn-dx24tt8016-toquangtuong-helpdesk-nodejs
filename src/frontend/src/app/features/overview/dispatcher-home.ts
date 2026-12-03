import { SurfaceCard } from '../../shared/ui/work-surfaces';
import { Component, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { auditTime, catchError, EMPTY, merge, Subject, switchMap, timer } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { AssignmentCountdown } from '../../shared/ui/assignment-countdown';
import { Notifications } from '../notifications/notifications';
import { Session } from '../../core/auth/session';
import { QuickTicket } from '../workspace/quick-ticket';

interface Overview {
  unassigned: number;
  dueSoon: number;
  waiting: number;
  waitingChats: number;
  tickets: { id: number; code: string; title: string; autoAssignAt: string }[];
  chats: { id: number; state: string; requesterName: string }[];
}

@Component({
  imports: [SurfaceCard, Translate, RouterLink, AssignmentCountdown, QuickTicket],
  template: `
    <header class="page-heading">
      <div>
        <h1>{{ 'dispatcher_overview' | t }}</h1>
        <p>{{ 'dispatcher_overview_help' | t }}</p>
      </div>
      <a routerLink="/admin-management/tasks" class="primary">{{ 'tasks_dispatch' | t }}</a>
    </header>
    <app-quick-ticket #preview [names]="names" [scope]="{}" (changed)="reload.next()" />
    @if (error()) {
      <p class="notice error" role="alert">{{ error() | t }}</p>
    }
    @if (data(); as overview) {
      <div class="dispatch-kpis">
        @for (entry of kpis; track entry.key) {
          <article
            class="panel"
            appSurfaceCard
            [class.dispatch-warning]="entry.key === 'dueSoon' && overview.dueSoon > 0"
          >
            <span class="stat-icon"
              ><i class="bi" [class]="entry.icon" aria-hidden="true"></i
            ></span>
            <div>
              <span>{{ entry.label | t }}</span
              ><strong>{{ overview[entry.key] }}</strong>
              @if (entry.key === 'dueSoon' && overview.dueSoon && nextAssignment()) {
                <app-assignment-countdown [at]="nextAssignment()" />
              }
            </div>
          </article>
        }
      </div>
      <div class="dispatch-overview">
        <section class="panel" appSurfaceCard>
          <h2>{{ 'dispatch_pending_tickets' | t }}</h2>
          @for (ticket of overview.tickets; track ticket.id) {
            <div class="dispatch-overview-row">
              <button type="button" class="text-button" (click)="preview.open(ticket.id)">
                <strong>{{ ticket.code }}</strong> {{ ticket.title }}
              </button>
              <app-assignment-countdown [at]="ticket.autoAssignAt" />
              @if (session.can('ticket:assign')) {
                <button type="button" class="secondary" (click)="preview.open(ticket.id, 'assign')">
                  <i class="bi bi-person-plus" aria-hidden="true"></i>
                  {{ 'dispatch_assign_now' | t }}
                </button>
              }
            </div>
          } @empty {
            <div class="dispatch-empty">
              <i class="bi bi-inbox" aria-hidden="true"></i>
              <p>{{ 'no_matching_results' | t }}</p>
            </div>
          }
        </section>
        <section class="panel" appSurfaceCard>
          <h2>{{ 'live_support_queue' | t }}</h2>
          @for (chat of overview.chats; track chat.id) {
            <div class="dispatch-overview-row">
              <strong>{{ chat.requesterName }}</strong>
              <span>{{ 'live_support_state_' + chat.state | t }}</span>
              @if (chat.state === 'WAITING_AGENT' && session.can('chat:claim')) {
                <button
                  type="button"
                  class="secondary"
                  [disabled]="claiming() !== null"
                  (click)="claim(chat.id)"
                >
                  <i class="bi bi-headset" aria-hidden="true"></i> {{ 'live_support_claim' | t }}
                </button>
              } @else if (chat.state === 'HUMAN' && session.can('chat:view')) {
                <a
                  class="secondary"
                  routerLink="/admin-management/live-support"
                  [queryParams]="{ chat: chat.id }"
                >
                  {{ 'view_action' | t }}
                </a>
              }
            </div>
          } @empty {
            <div class="dispatch-empty">
              <i class="bi bi-chat-dots" aria-hidden="true"></i>
              <p>{{ 'live_support_empty' | t }}</p>
            </div>
          }
        </section>
      </div>
    } @else if (!error()) {
      <p role="status">{{ 'loading' | t }}</p>
    }
  `,
})
export class DispatcherHome {
  readonly names = new Map<number, string>();
  readonly data = signal<Overview | null>(null);
  readonly error = signal('');
  readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  readonly reload = new Subject<void>();
  readonly claiming = signal<number | null>(null);
  readonly now = signal(Date.now());
  readonly nextAssignment = computed(
    () =>
      this.data()?.tickets.find((ticket) => Date.parse(ticket.autoAssignAt) > this.now())
        ?.autoAssignAt ?? null,
  );
  readonly kpis = [
    { key: 'unassigned', label: 'unassigned', icon: 'bi-inboxes' },
    { key: 'dueSoon', label: 'dispatch_due_soon', icon: 'bi-alarm' },
    { key: 'waitingChats', label: 'dispatch_live_sessions', icon: 'bi-chat-dots' },
    { key: 'waiting', label: 'dispatch_waiting_info', icon: 'bi-reply' },
  ] as const;

  constructor() {
    const notifications = inject(Notifications);
    timer(1000, 1000)
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.now.set(Date.now()));
    merge(
      timer(0, 15000),
      this.reload,
      notifications.ticketChanges,
      notifications.liveSupportChanges,
    )
      .pipe(
        auditTime(120),
        switchMap(() =>
          this.http
            .get<ApiResponse<Overview>>('/api/v1/tickets/dispatch-overview', {
              context: new HttpContext().set(silentRequest, true),
            })
            .pipe(
              catchError((error) => {
                this.error.set(errorKey(error));
                return EMPTY;
              }),
            ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ data }) => {
        this.error.set('');
        this.data.set(data);
      });
  }
  claim(id: number) {
    if (this.claiming() !== null) return;
    this.claiming.set(id);
    this.http.post('/api/v1/live-support/' + id + '/claim', {}).subscribe({
      next: () => {
        this.claiming.set(null);
        this.reload.next();
      },
      error: (error) => {
        this.error.set(errorKey(error));
        this.claiming.set(null);
      },
    });
  }
}
