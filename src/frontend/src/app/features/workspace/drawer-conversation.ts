import { DatePipe } from '@angular/common';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { httpResource, HttpContext } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { auditTime, finalize, merge, timer } from 'rxjs';
import { Session } from '../../core/auth/session';
import { Translate, errorKey } from '../../core/i18n/i18n';
import { silentRequest } from '../../core/http/network-progress';
import { WorkspaceService } from '../../shared/data/workspace.service';
import { Row, TicketComment, TicketDetails } from '../../shared/data/workspace.types';
import { Notifications } from '../notifications/notifications';

@Component({
  selector: 'app-drawer-conversation',
  imports: [DatePipe, FormsModule, Translate],
  template: `
    <section
      class="drawer-section desk-conversation"
      aria-label="{{ 'desk_ticket_conversation' | t }}"
    >
      <h3>{{ 'desk_ticket_conversation' | t }}</h3>
      @if (thread.error(); as failure) {
        <p class="notice error" role="alert">{{ formatError(failure) | t }}</p>
        <button type="button" class="text-button" (click)="thread.reload()">
          {{ 'try_again' | t }}
        </button>
      } @else if (thread.hasValue()) {
        <ol class="drawer-timeline" tabindex="0" [attr.aria-label]="'desk_ticket_conversation' | t">
          @for (message of thread.value().data; track message.id) {
            <li>
              <div class="drawer-event">
                <div>
                  <strong>{{ message.authorName }}</strong>
                  @if (message.internal) {
                    <span class="badge">{{ 'internal_note' | t }}</span>
                  }
                </div>
                <time [attr.datetime]="message.createdAt">{{
                  message.createdAt | date: 'dd/MM HH:mm' : '+0700'
                }}</time>
              </div>
              <p class="drawer-event-note">{{ message.body }}</p>
              @for (file of message.attachments ?? []; track file.id) {
                <a [href]="'/api/v1/tickets/' + ticket().id + '/attachments/' + file.id">{{
                  file.name
                }}</a>
              }
            </li>
          } @empty {
            <li class="muted">{{ 'no_comments' | t }}</li>
          }
        </ol>
      } @else {
        <p class="muted" role="status">{{ 'loading' | t }}</p>
      }
      @if (expired()) {
        <p class="muted">{{ 'api_CHAT_EXPIRED' | t }}</p>
      } @else if (canWrite()) {
        <form class="field" (ngSubmit)="send()">
          <label class="field"
            >{{ 'desk_message' | t }}
            <textarea
              name="desk-message"
              rows="3"
              maxlength="5000"
              required
              [(ngModel)]="body"
              [disabled]="saving()"
            ></textarea>
          </label>
          @if (isHandler()) {
            <label class="desk-conversation-private"
              ><input name="desk-internal" type="checkbox" [(ngModel)]="internal" />{{
                'internal_note' | t
              }}</label
            >
          }
          <button type="submit" class="primary" [disabled]="saving() || !body.trim()">
            {{ 'send_comment' | t }}
          </button>
        </form>
      }
      @if (error()) {
        <p class="notice error" role="alert">{{ error() | t }}</p>
      }
    </section>
  `,
})
export class DrawerConversation {
  readonly ticket = input.required<Row & TicketDetails>();
  readonly sent = output<void>();
  private readonly service = inject(WorkspaceService);
  private readonly session = inject(Session);
  readonly formatError = errorKey;
  readonly saving = signal(false);
  readonly error = signal('');
  private readonly now = signal(Date.now());
  readonly thread = httpResource<{ data: TicketComment[]; meta: { chatExpiresAt: string | null } }>(
    () => ({
      url: '/api/v1/tickets/' + this.ticket().id + '/comments',
      context: new HttpContext().set(silentRequest, true),
    }),
  );
  readonly expired = computed(() => {
    const expiry = this.thread.hasValue()
      ? this.thread.value().meta.chatExpiresAt
      : this.ticket()['chatExpiresAt'];
    return Boolean(
      this.ticket().mergedInto || (expiry && Date.parse(String(expiry)) <= this.now()),
    );
  });
  readonly isHandler = computed(
    () =>
      this.session.hasRole('TECHNICIAN') &&
      this.session.can('ticket:edit') &&
      this.ticket()['assigneeId'] === this.session.account()?.id &&
      this.ticket().canProcess === true,
  );
  readonly canWrite = computed(
    () =>
      this.session.can('ticket:comment') &&
      (this.isHandler() ||
        (this.ticket()['requesterId'] === this.session.account()?.id &&
          this.ticket()['status'] !== 'PENDING_CUSTOMER')),
  );
  body = '';
  internal = false;

  constructor() {
    merge(inject(Notifications).ticketChanges, timer(30000, 30000))
      .pipe(auditTime(200), takeUntilDestroyed())
      .subscribe(() => {
        this.now.set(Date.now());
        if (!this.saving()) this.thread.reload();
      });
  }

  dirty() {
    return this.body.trim().length > 0;
  }

  send() {
    const body = this.body.trim();
    if (!body || !this.canWrite() || this.expired() || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.service
      .addComment(this.ticket().id, body, this.isHandler() && this.internal)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => {
          this.body = '';
          this.thread.reload();
          this.sent.emit();
        },
        error: (error) => this.error.set(errorKey(error)),
      });
  }
}
