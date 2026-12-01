import { Component, inject, signal } from '@angular/core';
import { HttpClient, HttpContext } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { auditTime, catchError, EMPTY, merge, switchMap, timer } from 'rxjs';
import { ApiResponse } from '../../core/http/api-response';
import { silentRequest } from '../../core/http/network-progress';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { AssignmentCountdown } from '../../shared/ui/assignment-countdown';
import { Notifications } from '../notifications/notifications';
import { QuickTicket } from '../workspace/quick-ticket';

interface Overview {
  unassigned: number;
  dueSoon: number;
  waiting: number;
  activeChats: number;
  tickets: { id: number; code: string; title: string; autoAssignAt: string }[];
  chats: { id: number; state: string; requesterName: string }[];
}

@Component({
  imports: [Translate, RouterLink, AssignmentCountdown, QuickTicket],
  template: `
    <header class="page-heading">
      <div>
        <h1>{{ 'dispatcher_overview' | t }}</h1>
        <p>{{ 'dispatcher_overview_help' | t }}</p>
      </div>
      <a routerLink="/admin-management/tasks" class="primary">{{ 'tasks_dispatch' | t }}</a>
    </header>
    <app-quick-ticket #preview [names]="names" [scope]="{}" />
    @if (error()) {
      <p class="notice error" role="alert">{{ error() | t }}</p>
    }
    @if (data(); as overview) {
      <div class="dispatch-kpis">
        @for (entry of kpis; track entry.key) {
          <article class="panel">
            <span class="stat-icon"
              ><i class="bi" [class]="entry.icon" aria-hidden="true"></i
            ></span>
            <div>
              <span>{{ entry.label | t }}</span
              ><strong>{{ overview[entry.key] }}</strong>
            </div>
          </article>
        }
      </div>
      <div class="dispatch-overview">
        <section class="panel">
          <h2>{{ 'dispatch_pending_tickets' | t }}</h2>
          @for (ticket of overview.tickets; track ticket.id) {
            <button type="button" class="dispatch-overview-row" (click)="preview.open(ticket.id)">
              <strong>{{ ticket.code }}</strong
              ><span>{{ ticket.title }}</span
              ><app-assignment-countdown [at]="ticket.autoAssignAt" />
            </button>
          } @empty {
            <p>{{ 'no_matching_results' | t }}</p>
          }
        </section>
        <section class="panel">
          <h2>{{ 'live_support_queue' | t }}</h2>
          @for (chat of overview.chats; track chat.id) {
            <a
              routerLink="/admin-management/live-support"
              [queryParams]="{ chat: chat.id }"
              class="dispatch-overview-row"
            >
              <strong>{{ chat.requesterName }}</strong
              ><span>{{ 'live_support_state_' + chat.state | t }}</span>
            </a>
          } @empty {
            <p>{{ 'live_support_empty' | t }}</p>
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
  readonly kpis = [
    { key: 'unassigned', label: 'unassigned', icon: 'bi-inboxes' },
    { key: 'dueSoon', label: 'dispatch_due_soon', icon: 'bi-alarm' },
    { key: 'activeChats', label: 'dispatch_live_sessions', icon: 'bi-chat-dots' },
    { key: 'waiting', label: 'dispatch_waiting_info', icon: 'bi-reply' },
  ] as const;

  constructor() {
    const http = inject(HttpClient);
    const notifications = inject(Notifications);
    merge(timer(0, 15000), notifications.ticketChanges, notifications.liveSupportChanges)
      .pipe(
        auditTime(120),
        switchMap(() =>
          http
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
}
